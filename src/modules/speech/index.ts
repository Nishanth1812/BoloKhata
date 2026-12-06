import type { AudioPayload, Language, SpeechToText, TextToSpeech } from '@/modules/voice/ports';
import { SpeechError } from './errors';
import { createGroqSpeechToText } from './groq';
import { createSarvamSpeechToText, createSarvamTextToSpeech } from './sarvam';

export { SpeechError, type SpeechErrorCode } from './errors';
export {
  MAX_AUDIO_BYTES, MAX_AUDIO_BASE64_CHARS, SUPPORTED_AUDIO_MIME_TYPES,
  isSupportedAudioMimeType, isValidBase64Audio,
} from './audio';
export { createSarvamSpeechToText, createSarvamTextToSpeech } from './sarvam';
export { createGroqSpeechToText } from './groq';

/**
 * Sarvam first, Groq when Sarvam is unconfigured or fails. Any typed failure (provider,
 * timeout, invalid response, locally rejected audio) falls through; local checks in the
 * fallback are cheap and never reach the network for audio both providers reject.
 */
export function createFallbackSpeechToText(
  primary: SpeechToText | null | undefined,
  fallback: SpeechToText | null | undefined,
): SpeechToText {
  return {
    async transcribe(audio: AudioPayload, language: Language): Promise<string> {
      if (primary) {
        try {
          return await primary.transcribe(audio, language);
        } catch (error) {
          if (error instanceof SpeechError && fallback) {
            return fallback.transcribe(audio, language);
          }
          throw error;
        }
      }
      if (fallback) return fallback.transcribe(audio, language);
      throw new SpeechError('not_configured');
    },
  };
}

export type SpeechProviderOptions = {
  sarvamApiKey?: string;
  groqApiKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxAudioBytes?: number;
};

/** Composed STT from whichever server keys are configured; null when neither is set. */
export function createSpeechToText(options: SpeechProviderOptions): SpeechToText | null {
  if (!options.sarvamApiKey && !options.groqApiKey) return null;
  const shared = { fetch: options.fetch, timeoutMs: options.timeoutMs, maxAudioBytes: options.maxAudioBytes };
  return createFallbackSpeechToText(
    options.sarvamApiKey ? createSarvamSpeechToText({ ...shared, apiKey: options.sarvamApiKey }) : null,
    options.groqApiKey ? createGroqSpeechToText({ ...shared, apiKey: options.groqApiKey }) : null,
  );
}

/** Sarvam TTS when its key is configured; otherwise null (callers fall back to browser speech). */
export function createTextToSpeech(options: SpeechProviderOptions): TextToSpeech | null {
  if (!options.sarvamApiKey) return null;
  return createSarvamTextToSpeech({
    apiKey: options.sarvamApiKey,
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    maxAudioBytes: options.maxAudioBytes,
  });
}
