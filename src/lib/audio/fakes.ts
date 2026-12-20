import {
  type AudioPayload,
  type Language,
  type VadCallbacks,
  type VoiceActivityDetector,
  type VoiceAdapters,
  type VoicePlayer,
  type VoiceRecorder,
  type VoiceSpeech,
  TranscriptionError,
} from './types';

/** Placeholder audio for the fake recorder. It is never decoded or sent to a provider. */
export const CANNED_AUDIO: AudioPayload = { mimeType: 'audio/webm', base64: 'AAAA' };

export type RecorderLog = { active: boolean; starts: number; stops: number; cancels: number };

/** Recorder fake: start resolves, stop resolves the canned payload. Records calls for assertions. */
export function createScriptedRecorder(payload: AudioPayload = CANNED_AUDIO): VoiceRecorder & { log: RecorderLog } {
  const log: RecorderLog = { active: false, starts: 0, stops: 0, cancels: 0 };
  return {
    log,
    async start() {
      log.starts += 1;
      log.active = true;
    },
    async stop() {
      log.stops += 1;
      log.active = false;
      return payload;
    },
    cancel() {
      log.cancels += 1;
      log.active = false;
    },
  };
}

/** Speech fake: returns scripted transcripts in order. An empty queue behaves like silence. */
export function createScriptedSpeech(transcripts: readonly string[] = []): VoiceSpeech & { queue: string[]; calls: number } {
  const speech = {
    queue: [...transcripts],
    calls: 0,
    async transcribe(): Promise<string> {
      speech.calls += 1;
      const next = speech.queue.shift();
      if (next === undefined) throw new TranscriptionError();
      return next;
    },
  };
  return speech;
}

/** Player fake: resolves immediately and records what it was asked to play or say. */
export function createFakePlayer(): VoicePlayer & { played: AudioPayload[]; spoken: { text: string; language: Language }[]; stopped: number } {
  const player = {
    played: [] as AudioPayload[],
    spoken: [] as { text: string; language: Language }[],
    stopped: 0,
    async play(audio: AudioPayload) {
      player.played.push(audio);
    },
    async speak(text: string, language: Language) {
      player.spoken.push({ text, language });
    },
    stop() {
      player.stopped += 1;
    },
  };
  return player;
}

export type VadLog = { active: boolean; starts: number; stops: number; disposes: number };

/**
 * VAD fake: inert until a test triggers speech events. Events fired while stopped are dropped,
 * matching a paused detector that must stay quiet during assistant playback.
 */
export function createFakeVad(): VoiceActivityDetector & {
  log: VadLog;
  triggerSpeechStart: () => void;
  triggerSpeechEnd: (audio?: AudioPayload) => void;
  triggerLevel: (level: number) => void;
} {
  const log: VadLog = { active: false, starts: 0, stops: 0, disposes: 0 };
  let callbacks: VadCallbacks | null = null;
  return {
    log,
    async start(next: VadCallbacks) {
      callbacks = next;
      log.starts += 1;
      log.active = true;
    },
    stop() {
      log.stops += 1;
      log.active = false;
    },
    dispose() {
      log.disposes += 1;
      log.active = false;
    },
    triggerSpeechStart() {
      if (log.active) callbacks?.onSpeechStart();
    },
    triggerSpeechEnd(audio?: AudioPayload) {
      if (log.active) callbacks?.onSpeechEnd(audio);
    },
    triggerLevel(level: number) {
      if (log.active) callbacks?.onLevel?.(level);
    },
  };
}

export function createFakeAdapters(transcripts: readonly string[] = []): VoiceAdapters {
  return { recorder: createScriptedRecorder(), speech: createScriptedSpeech(transcripts), player: createFakePlayer() };
}
