import { useEffect, useRef, useState } from 'react';
import type { AudioPayload, Language, VoiceAdapters } from '@/lib/audio/types';
import { MicrophoneError } from '@/lib/audio/types';
import { type SessionView, type VoiceFailure, getSession, sendTurn, startSession } from '@/lib/api/voice-api';

/** Business and audio phases the screen renders. Status labels are derived from these plus the flags below. */
export type VoicePhase = 'idle' | 'requesting-mic' | 'listening' | 'processing' | 'speaking' | 'saved' | 'error';

export type VoiceFault = { message: string; action: 'retry' | 'new' | null };

export type VoiceUi = {
  phase: VoicePhase;
  language: Language;
  hasSession: boolean;
  /** Completed, cancelled or expired. Further turns are refused. */
  closed: boolean;
  /** The assistant asked a question and is waiting for the answer. */
  awaitingAnswer: boolean;
  micActive: boolean;
  micBlocked: boolean;
  transcript: string | null;
  reply: { text: string; language: Language } | null;
  balance: { customerName: string; amountPaise: number } | null;
  /** Set only when the server reports a committed transaction. */
  committedTransactionId: string | null;
  notice: string | null;
  fault: VoiceFault | null;
};

export const MAX_TRANSCRIPT_CHARS = 500;
export const DEFAULT_LANGUAGE: Language = 'hi-IN';
/** Hands-free listening ends back at idle after this long without speech. A speech start clears it. */
export const SILENCE_TIMEOUT_MS = 15_000;

const MIC_DENIED_NOTICE = 'Microphone access is blocked. Type your message below, or allow the microphone in browser settings and tap Try microphone again.';
const MIC_UNAVAILABLE_NOTICE = 'No microphone is available on this device. Type your message below.';
const STALE_NOTICE = 'Your conversation was out of date, so it has been refreshed. Please say or type that again.';
const HEARD_NOTHING_NOTICE = 'I did not catch that. Tap the microphone to try again, or type it.';
const RECORD_FAILED_NOTICE = 'We could not record that. Tap the microphone to try again.';
const AUDIO_FAILED_NOTICE = 'Audio could not play. The reply is shown on screen.';

const FAULT_COPY: Record<VoiceFailure, VoiceFault> = {
  network: { message: 'Network problem. Check your connection, then try again.', action: 'retry' },
  unauthorized: { message: 'Your session is no longer valid. Start again.', action: 'new' },
  session_not_found: { message: 'We could not find this conversation. Start a new one.', action: 'new' },
  session_expired: { message: 'This conversation expired after 10 minutes without activity. Start a new one.', action: 'new' },
  session_closed: { message: 'This conversation is already finished. Start a new one.', action: 'new' },
  version_conflict: { message: 'Your conversation was out of date. Try again.', action: 'retry' },
  not_configured: { message: 'The voice service is not set up yet. Please try again later.', action: null },
  rate_limited: { message: 'Too many requests. Wait a moment, then try again.', action: 'retry' },
  server: { message: 'Something went wrong. Please try again.', action: 'retry' },
};

type Session = { id: string; version: number; language: Language; closed: boolean };
type RetryAction = { kind: 'start'; language: Language } | { kind: 'turn'; transcript: string } | { kind: 'refresh' };
type Presentation = { playable: boolean; listen: boolean };

function initialUi(language: Language): VoiceUi {
  return {
    phase: 'idle', language, hasSession: false, closed: false, awaitingAnswer: false, micActive: false, micBlocked: false,
    transcript: null, reply: null, balance: null, committedTransactionId: null, notice: null, fault: null,
  };
}

/**
 * Drives one voice conversation against the voice API. Every microphone call happens inside a user action or
 * after a reply in the same conversation; nothing records on mount. Only server fields decide what counts as saved.
 */
export function useVoiceSession(adapters: VoiceAdapters) {
  const [ui, setUi] = useState<VoiceUi>(() => initialUi(DEFAULT_LANGUAGE));
  const adaptersRef = useRef(adapters);
  const session = useRef<Session | null>(null);
  const micOn = useRef(false);
  const busy = useRef(false);
  /** Bumped by end, unmount and every new conversation, so late responses are ignored. */
  const generation = useRef(0);
  const lastRetry = useRef<RetryAction | null>(null);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const patch = (next: Partial<VoiceUi>) => setUi((prev) => ({ ...prev, ...next }));

  useEffect(() => {
    const vad = adaptersRef.current.vad;
    return () => {
      generation.current += 1;
      stopAll();
      void vad?.dispose?.();
    };
    // Adapters are stable for the life of the screen; the cleanup only needs the refs above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearSilenceTimer() {
    if (silenceTimer.current) {
      clearTimeout(silenceTimer.current);
      silenceTimer.current = null;
    }
  }

  /** Silences voice activity detection and its timeout without ending a capture the caller owns. */
  function stopVad() {
    clearSilenceTimer();
    void adaptersRef.current.vad?.stop();
  }

  function stopMic() {
    clearSilenceTimer();
    if (!micOn.current) return;
    micOn.current = false;
    adaptersRef.current.recorder.cancel();
    void adaptersRef.current.vad?.stop();
  }

  function stopAll() {
    stopMic();
    stopVad();
    adaptersRef.current.player.stop();
  }

  function armSilenceTimer(gen: number) {
    clearSilenceTimer();
    if (!adaptersRef.current.vad) return;
    silenceTimer.current = setTimeout(() => {
      silenceTimer.current = null;
      if (gen !== generation.current || !micOn.current) return;
      stopMic();
      patch({ phase: 'idle', micActive: false, notice: HEARD_NOTHING_NOTICE });
    }, SILENCE_TIMEOUT_MS);
  }

  /**
   * Starts hands-free detection for the current capture. Detection ending a turn calls finishSpeaking;
   * detection failing (missing assets, no AudioWorklet) leaves the manual tap-to-stop path working.
   */
  async function startVad(gen: number) {
    const vad = adaptersRef.current.vad;
    if (!vad) return;
    try {
      await vad.start({
        onSpeechStart: () => {
          if (gen === generation.current) clearSilenceTimer();
        },
        onSpeechEnd: () => {
          if (gen === generation.current) void finishSpeaking();
        },
      });
    } catch {
      return;
    }
    if (gen !== generation.current || !micOn.current) {
      void vad.stop();
      return;
    }
    armSilenceTimer(gen);
  }

  /** Returns null when the microphone is active, otherwise the reason it is not. */
  async function startMic(gen: number): Promise<'denied' | 'unavailable' | null> {
    if (micOn.current) return null;
    try {
      // Called synchronously so a user gesture that triggered this call still applies to the permission prompt.
      await adaptersRef.current.recorder.start();
    } catch (error) {
      if (gen !== generation.current) return 'unavailable';
      return error instanceof MicrophoneError && error.failure === 'denied' ? 'denied' : 'unavailable';
    }
    if (gen !== generation.current) {
      adaptersRef.current.recorder.cancel();
      return 'unavailable';
    }
    micOn.current = true;
    return null;
  }

  /** Claims the single in-flight slot. Returns null when another action is still running. */
  function begin(): number | null {
    if (busy.current) return null;
    busy.current = true;
    return generation.current;
  }

  function settle(gen: number) {
    if (gen === generation.current) busy.current = false;
  }

  async function presentView(gen: number, view: SessionView, transcript: string | null, options: Presentation) {
    const closed = view.state === 'Completed' || view.state === 'Cancelled';
    const awaiting = view.state === 'Clarification' || view.state === 'AwaitingConfirmation';
    const committed = view.committedTransactionId;
    session.current = { id: view.sessionId, version: view.version, language: view.language, closed };
    const player = adaptersRef.current.player;
    const audio: AudioPayload | null = options.playable && view.reply ? (view.audio ?? null) : null;
    // Text-only replies fall back to the device voice; a payload audio reply always takes precedence.
    const speakText = options.playable && view.reply && !audio && player.speak ? view.reply.text : null;
    const speaking = Boolean(audio || speakText);
    patch({
      hasSession: true,
      closed,
      awaitingAnswer: awaiting,
      transcript,
      reply: view.reply ? { text: view.reply.text, language: view.language } : null,
      balance: view.balance ?? null,
      committedTransactionId: committed,
      fault: null,
      phase: speaking ? 'speaking' : 'processing',
    });
    if (speaking) {
      // Nothing may listen while the assistant speaks, or it would capture (and obey) its own reply.
      stopMic();
      try {
        if (audio) await player.play(audio);
        else if (speakText !== null && player.speak) await player.speak(speakText, view.language);
      } catch {
        if (gen !== generation.current) return;
        patch({ notice: AUDIO_FAILED_NOTICE });
      }
      if (gen !== generation.current) return;
    }
    if (options.listen && !closed) {
      const failure = await startMic(gen);
      if (gen !== generation.current) return;
      patch({
        phase: failure ? 'idle' : 'listening',
        micActive: micOn.current,
        micBlocked: failure !== null,
        notice: failure ? micNotice(failure) : null,
      });
      if (!failure) void startVad(gen);
      return;
    }
    stopMic();
    patch({ phase: committed ? 'saved' : 'idle', micActive: false });
  }

  async function handleFailure(gen: number, failure: VoiceFailure, retry: RetryAction) {
    if (gen !== generation.current) return;
    if (failure === 'version_conflict' && retry.kind === 'turn') {
      await refresh(gen, STALE_NOTICE);
      return;
    }
    if (failure === 'session_expired' || failure === 'session_closed') {
      if (session.current) session.current.closed = true;
      stopAll();
    }
    if (failure === 'session_not_found' || failure === 'unauthorized') {
      session.current = null;
      stopAll();
    }
    const copy = FAULT_COPY[failure];
    lastRetry.current = copy.action === 'retry' ? retry : null;
    patch({ phase: 'error', micActive: false, closed: session.current?.closed ?? false, fault: copy });
  }

  async function refresh(gen: number, notice: string | null) {
    const current = session.current;
    if (!current) return;
    const result = await getSession(current.id);
    if (gen !== generation.current) return;
    if (!result.ok) {
      await handleFailure(gen, result.failure, { kind: 'refresh' });
      return;
    }
    await presentView(gen, result.view, null, { playable: false, listen: false });
    if (gen === generation.current && notice) patch({ notice });
  }

  async function turn(gen: number, transcript: string) {
    const current = session.current;
    if (!current || current.closed) return;
    stopMic();
    lastRetry.current = { kind: 'turn', transcript };
    patch({ phase: 'processing', transcript, notice: null, fault: null, micActive: false });
    const result = await sendTurn({ sessionId: current.id, version: current.version, transcript });
    if (gen !== generation.current) return;
    if (result.ok) {
      await presentView(gen, result.view, transcript, { playable: true, listen: result.view.listenAfterSpeak });
      return;
    }
    await handleFailure(gen, result.failure, { kind: 'turn', transcript });
  }

  async function start(language: Language) {
    const gen = begin();
    if (gen === null) return;
    try {
      session.current = null;
      lastRetry.current = null;
      patch({ ...initialUi(language), phase: 'requesting-mic' });
      // The microphone is requested in the same tap as the session, before any await can drop the gesture.
      const [failure, result] = await Promise.all([startMic(gen), startSession(language)]);
      if (gen !== generation.current) return;
      if (!result.ok) {
        stopMic();
        lastRetry.current = { kind: 'start', language };
        await handleFailure(gen, result.failure, { kind: 'start', language });
        return;
      }
      patch({ micBlocked: failure !== null, notice: failure ? micNotice(failure) : null });
      await presentView(gen, result.view, null, { playable: true, listen: failure === null && result.view.listenAfterSpeak });
    } finally {
      settle(gen);
    }
  }

  async function finishSpeaking() {
    const current = session.current;
    if (!micOn.current || !current || current.closed) return;
    const gen = begin();
    if (gen === null) return;
    try {
      patch({ phase: 'processing', micActive: false });
      stopVad();
      let audio: AudioPayload;
      try {
        audio = await adaptersRef.current.recorder.stop();
      } catch {
        micOn.current = false;
        if (gen === generation.current) patch({ phase: 'idle', notice: RECORD_FAILED_NOTICE });
        return;
      }
      micOn.current = false;
      if (gen !== generation.current) return;
      let transcript = '';
      try {
        transcript = (await adaptersRef.current.speech.transcribe(audio, current.language)).trim();
      } catch {
        transcript = '';
      }
      if (gen !== generation.current) return;
      if (!transcript) {
        patch({ phase: 'idle', notice: HEARD_NOTHING_NOTICE });
        return;
      }
      await turn(gen, transcript.slice(0, MAX_TRANSCRIPT_CHARS));
    } finally {
      settle(gen);
    }
  }

  async function submitText(raw: string) {
    const transcript = raw.trim().slice(0, MAX_TRANSCRIPT_CHARS);
    if (!transcript || !session.current || session.current.closed) return;
    const gen = begin();
    if (gen === null) return;
    try {
      await turn(gen, transcript);
    } finally {
      settle(gen);
    }
  }

  /** Second tap after a denied or unavailable microphone, or a fresh tap while idle. Always a user gesture. */
  async function enableMicrophone() {
    const current = session.current;
    if (!current || current.closed || micOn.current) return;
    const gen = begin();
    if (gen === null) return;
    try {
      patch({ phase: 'requesting-mic', notice: null });
      const failure = await startMic(gen);
      if (gen !== generation.current) return;
      patch({
        phase: failure ? 'idle' : 'listening',
        micActive: micOn.current,
        micBlocked: failure !== null,
        notice: failure ? micNotice(failure) : null,
      });
      if (!failure) void startVad(gen);
    } finally {
      settle(gen);
    }
  }

  async function retry() {
    const action = lastRetry.current;
    if (!action) return;
    if (action.kind === 'start') {
      await start(action.language);
      return;
    }
    const gen = begin();
    if (gen === null) return;
    try {
      if (action.kind === 'turn') await turn(gen, action.transcript);
      else await refresh(gen, null);
    } finally {
      settle(gen);
    }
  }

  /** Ends the conversation on this device. Stops the microphone and playback. Pending drafts are never committed. */
  function end() {
    generation.current += 1;
    busy.current = false;
    stopAll();
    session.current = null;
    lastRetry.current = null;
    setUi((prev) => initialUi(prev.language));
  }

  function newConversation() {
    const language = ui.language;
    end();
    void start(language);
  }

  return {
    ui,
    start: (language: Language) => void start(language),
    finishSpeaking: () => void finishSpeaking(),
    submitText: (text: string) => submitText(text),
    enableMicrophone: () => void enableMicrophone(),
    retry: () => void retry(),
    end,
    newConversation,
    setLanguage: (language: Language) => patch({ language }),
  };
}

function micNotice(failure: 'denied' | 'unavailable'): string {
  return failure === 'denied' ? MIC_DENIED_NOTICE : MIC_UNAVAILABLE_NOTICE;
}
