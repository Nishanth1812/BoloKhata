import { type AudioPayload, type Language, type VoicePlayer } from './types';

/**
 * Browser playback for server-synthesized reply audio, plus a speechSynthesis fallback for text-only
 * replies. Every play/speak promise settles exactly once: stop() rejects whatever is pending.
 */
export class BrowserVoicePlayer implements VoicePlayer {
  private audio: HTMLAudioElement | null = null;
  private audioUrl: string | null = null;
  private rejectPending: ((error: Error) => void) | null = null;

  async play(payload: AudioPayload): Promise<void> {
    this.stop();
    const blob = new Blob([base64ToBytes(payload.base64)], { type: payload.mimeType });
    const url = URL.createObjectURL(blob);
    const element = new Audio(url);
    this.audio = element;
    this.audioUrl = url;
    await new Promise<void>((resolve, reject) => {
      this.rejectPending = reject;
      const settle = (action: () => void) => {
        if (this.audio === element) {
          this.audio = null;
          this.audioUrl = null;
          this.rejectPending = null;
          URL.revokeObjectURL(url);
        }
        action();
      };
      element.onended = () => settle(resolve);
      element.onerror = () => settle(() => reject(new Error('audio playback failed')));
      try {
        const started: unknown = element.play();
        if (started instanceof Promise) {
          started.catch((error: unknown) => settle(() => reject(error instanceof Error ? error : new Error('audio playback failed'))));
        }
      } catch (error) {
        settle(() => reject(error instanceof Error ? error : new Error('audio playback failed')));
      }
    });
  }

  async speak(text: string, language: Language): Promise<void> {
    this.stop();
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
      throw new Error('speech synthesis unavailable');
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    await new Promise<void>((resolve, reject) => {
      this.rejectPending = reject;
      utterance.onend = () => {
        if (this.rejectPending === reject) this.rejectPending = null;
        resolve();
      };
      utterance.onerror = () => {
        if (this.rejectPending === reject) this.rejectPending = null;
        reject(new Error('speech synthesis failed'));
      };
      speechSynthesis.speak(utterance);
    });
  }

  stop(): void {
    const reject = this.rejectPending;
    this.rejectPending = null;
    if (this.audio) {
      const element = this.audio;
      this.audio = null;
      element.onended = null;
      element.onerror = null;
      element.pause();
    }
    if (this.audioUrl) {
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
    }
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    reject?.(new Error('playback stopped'));
  }
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
