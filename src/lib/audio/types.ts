export type Language = 'hi-IN' | 'te-IN' | 'en-IN';

/** Same shape as the server's AudioPayload. Kept local so the browser bundle does not import server modules. */
export type AudioPayload = { mimeType: string; base64: string };

/** Acquires the microphone and captures one utterance. The UI calls start only after a user tap. */
export interface VoiceRecorder {
  /** Rejects with MicrophoneError when access is denied or no input device is available. */
  start(): Promise<void>;
  /** Ends the capture, releases every track, and resolves with the utterance. */
  stop(): Promise<AudioPayload>;
  /** Discards the capture and releases every track. Safe to call when idle. */
  cancel(): void;
}

/** Turns one utterance into text. The transcript is untrusted; the server validates it. */
export interface VoiceSpeech {
  transcribe(audio: AudioPayload, language: Language): Promise<string>;
}

/** Plays synthesized reply audio. Rejects if playback fails. */
export interface VoicePlayer {
  play(audio: AudioPayload): Promise<void>;
  stop(): void;
}

export type VoiceAdapters = { recorder: VoiceRecorder; speech: VoiceSpeech; player: VoicePlayer };

export type MicrophoneFailure = 'denied' | 'unavailable';

export class MicrophoneError extends Error {
  readonly failure: MicrophoneFailure;
  constructor(failure: MicrophoneFailure) {
    super(`microphone ${failure}`);
    this.name = 'MicrophoneError';
    this.failure = failure;
  }
}

export class TranscriptionError extends Error {
  constructor() {
    super('no transcript');
    this.name = 'TranscriptionError';
  }
}
