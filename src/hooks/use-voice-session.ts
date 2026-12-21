import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioPayload, Language, VoiceAdapters } from '@/lib/audio/types';
import { MicrophoneError } from '@/lib/audio/types';
import { type SessionView, type VoiceFailure, getSession, sendTurn, startSession } from '@/lib/api/voice-api';
import {
  DEFAULT_LANGUAGE,
  MAX_TRANSCRIPT_CHARS,
  SILENCE_TIMEOUT_MS,
  faultCopy,
  initialUi,
  micNotice,
  noticeCopy,
  type VoiceUi,
} from './voice-session-state';

export { DEFAULT_LANGUAGE, MAX_TRANSCRIPT_CHARS, SILENCE_TIMEOUT_MS, type VoiceFault, type VoicePhase, type VoiceUi } from './voice-session-state';

type Session = { id: string; version: number; language: Language; closed: boolean };
type RetryAction = { kind: 'start'; language: Language } | { kind: 'turn'; transcript: string } | { kind: 'refresh' };
type Presentation = { playable: boolean; listen: boolean; detectRepeat?: boolean };

/**
 * Drives one voice conversation against the voice API. Every microphone call happens inside a user action or
 * after a reply in the same conversation; nothing records on mount. Only server fields decide what counts as saved.
 */
export function useVoiceSession(adapters: VoiceAdapters) {
  const [ui, setUi] = useState<VoiceUi>(() => initialUi(DEFAULT_LANGUAGE));
  const adaptersRef = useRef(adapters);
  const uiLanguage = useRef<Language>(DEFAULT_LANGUAGE);
  const session = useRef<Session | null>(null);
  const micOn = useRef(false);
  const busy = useRef(false);
  /** Bumped by end, unmount and every new conversation, so late responses are ignored. */
  const generation = useRef(0);
  const lastRetry = useRef<RetryAction | null>(null);
  const lastReplyText = useRef<string | null>(null);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const levelListeners = useRef(new Set<(level: number) => void>());
  const levelOpen = useRef(false);

  const patch = (next: Partial<VoiceUi>) => setUi((prev) => ({ ...prev, ...next }));

  const emitLevel = (raw: number) => {
    const level = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0;
    levelOpen.current = true;
    levelListeners.current.forEach((listener) => listener(level));
  };

  const resetLevel = () => {
    if (!levelOpen.current) return;
    levelOpen.current = false;
    levelListeners.current.forEach((listener) => listener(0));
  };

  const subscribeLevel = useCallback((listener: (level: number) => void) => {
    levelListeners.current.add(listener);
    return () => {
      levelListeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    const vad = adaptersRef.current.vad;
    try {
      void vad?.preload?.();
    } catch {
      // Best-effort preload; never blocks or breaks the screen.
    }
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
    resetLevel();
    void adaptersRef.current.vad?.stop();
  }

  function stopMic() {
    clearSilenceTimer();
    resetLevel();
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
      patch({ phase: 'idle', micActive: false, notice: noticeCopy(uiLanguage.current).heardNothing });
    }, SILENCE_TIMEOUT_MS);
  }

  /**
   * Starts hands-free detection for the current capture. Detection ending a turn calls finishSpeaking
   * with the VAD speech segment when available; detection failing leaves the manual tap-to-stop path working.
   */
  async function startVad(gen: number) {
    const vad = adaptersRef.current.vad;
    if (!vad) return;
    try {
      await vad.start({
        onSpeechStart: () => {
          if (gen === generation.current) clearSilenceTimer();
        },
        onSpeechEnd: (audio) => {
          if (gen === generation.current) void finishSpeaking(audio);
        },
        onLevel: (level) => {
          if (gen === generation.current && micOn.current && levelOpen.current) emitLevel(level);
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
    levelOpen.current = true;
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
    const draft = view.state === 'AwaitingConfirmation' && view.draft
      ? {
          customerName: view.draft.customerName,
          amountPaise: view.draft.amountPaise,
          priorBalancePaise: view.draft.isNewCustomer ? null : view.draft.priorBalancePaise,
          isNewCustomer: view.draft.isNewCustomer,
        }
      : null;
    const replyText = view.reply?.text ?? null;
    const repeated = Boolean(options.detectRepeat && replyText !== null && replyText === lastReplyText.current);
    if (options.detectRepeat) lastReplyText.current = replyText;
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
      draft,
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
        patch({ notice: noticeCopy(uiLanguage.current).audioFailed });
      }
      if (gen !== generation.current) return;
    }
    if (options.listen && !closed) {
      if (repeated) {
        stopMic();
        patch({ phase: 'idle', micActive: false, notice: noticeCopy(uiLanguage.current).repeatedReply });
        return;
      }
      const failure = await startMic(gen);
      if (gen !== generation.current) return;
      patch({
        phase: failure ? 'idle' : 'listening',
        micActive: micOn.current,
        micBlocked: failure !== null,
        notice: failure ? micNotice(failure, uiLanguage.current) : null,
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
      await refresh(gen, noticeCopy(uiLanguage.current).stale);
      return;
    }
    const terminal = failure === 'session_expired' || failure === 'session_closed' || failure === 'session_not_found' || failure === 'unauthorized';
    if (failure === 'session_expired' || failure === 'session_closed') {
      if (session.current) session.current.closed = true;
      stopAll();
    }
    if (failure === 'session_not_found' || failure === 'unauthorized') {
      session.current = null;
      stopAll();
    }
    const copy = faultCopy(failure, uiLanguage.current);
    lastRetry.current = copy.action === 'retry' ? retry : null;
    patch({ phase: 'error', micActive: false, closed: session.current?.closed ?? false, fault: copy, ...(terminal ? { draft: null } : {}) });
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
      await presentView(gen, result.view, transcript, { playable: true, listen: result.view.listenAfterSpeak, detectRepeat: true });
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
      lastReplyText.current = null;
      uiLanguage.current = language;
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
      patch({ micBlocked: failure !== null, notice: failure ? micNotice(failure, language) : null });
      await presentView(gen, result.view, null, { playable: true, listen: failure === null && result.view.listenAfterSpeak });
    } finally {
      settle(gen);
    }
  }

  async function finishSpeaking(vadAudio?: AudioPayload) {
    const current = session.current;
    if (!micOn.current || !current || current.closed) return;
    const gen = begin();
    if (gen === null) return;
    try {
      patch({ phase: 'processing', micActive: false });
      stopVad();
      let audio: AudioPayload;
      if (vadAudio) {
        adaptersRef.current.recorder.cancel();
        audio = vadAudio;
      } else {
        try {
          audio = await adaptersRef.current.recorder.stop();
        } catch {
          micOn.current = false;
          if (gen === generation.current) patch({ phase: 'idle', notice: noticeCopy(uiLanguage.current).recordFailed });
          return;
        }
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
        patch({ phase: 'idle', notice: noticeCopy(uiLanguage.current).heardNothing });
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
        notice: failure ? micNotice(failure, uiLanguage.current) : null,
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
    lastReplyText.current = null;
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
    setLanguage: (language: Language) => {
      uiLanguage.current = language;
      patch({ language });
    },
    subscribeLevel,
  };
}
