import type { AudioPayload, Language, SpeechToText } from '@/modules/voice/ports';
import { audioFileName, audioToBlob, GROQ_AUDIO_MIME_TYPES } from './audio';
import { SpeechError } from './errors';
import { asRecord, postJson } from './provider-http';

/**
 * Request shape confirmed against console.groq.com speech-to-text docs:
 * POST multipart/form-data, `Authorization: Bearer <key>`, fields `file`,
 * `model=whisper-large-v3-turbo`, `language` as ISO-639-1, `response_format=json`.
 * Response JSON `{text, ...}`.
 */
const ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MODEL = 'whisper-large-v3-turbo';

/** Groq takes ISO-639-1 codes. */
const GROQ_LANGUAGES: Record<Language, string> = { 'hi-IN': 'hi', 'te-IN': 'te', 'en-IN': 'en' };

export type GroqOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxAudioBytes?: number;
};

export function createGroqSpeechToText(options: GroqOptions): SpeechToText {
  const fetchFn = options.fetch ?? fetch;
  return {
    async transcribe(audio: AudioPayload, language: Language): Promise<string> {
      const blob = audioToBlob(audio, GROQ_AUDIO_MIME_TYPES, options.maxAudioBytes);
      const form = new FormData();
      form.append('file', blob, audioFileName(audio.mimeType));
      form.append('model', MODEL);
      form.append('language', GROQ_LANGUAGES[language]);
      form.append('response_format', 'json');
      const data = asRecord(await postJson(fetchFn, ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${options.apiKey}` },
        body: form,
      }, options.timeoutMs));
      const text = data?.text;
      if (typeof text !== 'string') throw new SpeechError('invalid_response');
      return text.trim();
    },
  };
}
