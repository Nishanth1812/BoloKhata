import { z } from 'zod';
import { MAX_AUDIO_BASE64_CHARS, MAX_AUDIO_BYTES, isSupportedAudioMimeType, isValidBase64Audio } from '@/modules/speech';

export const LANGUAGES = ['hi-IN', 'te-IN', 'en-IN'] as const;
export const MAX_TRANSCRIPT_CHARS = 500; // Matches the intent parser's limit.

export const startSessionBody = z.strictObject({ language: z.enum(LANGUAGES) });
export const turnBody = z.strictObject({
  sessionId: z.uuid(),
  version: z.number().int().nonnegative().safe(),
  transcript: z.string().min(1).max(MAX_TRANSCRIPT_CHARS),
});
export const sessionIdParam = z.uuid();

/** One recorded utterance as base64 audio. Mime may carry codec parameters (MediaRecorder). */
export const transcribeBody = z.strictObject({
  audio: z.strictObject({
    mimeType: z.string().min(1).max(128).refine(isSupportedAudioMimeType),
    base64: z.string().min(4).max(MAX_AUDIO_BASE64_CHARS)
      .refine(value => isValidBase64Audio(value, MAX_AUDIO_BYTES)),
  }),
  language: z.enum(LANGUAGES),
});
