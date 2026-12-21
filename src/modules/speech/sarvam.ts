import type { AudioPayload, Language, SpeechToText, TextToSpeech } from '@/modules/voice/ports';
import { audioFileName, audioToBlob, SARVAM_AUDIO_MIME_TYPES } from './audio';
import { SpeechError } from './errors';
import { asRecord, postJson } from './provider-http';

/**
 * Request shapes confirmed against docs.sarvam.ai (speech-to-text and text-to-speech REST guides):
 * - STT: POST multipart/form-data, `api-subscription-key` header, fields `file`, `model=saaras:v4`,
 *   `mode=codemix`, `language_code` (BCP-47). Response JSON `{request_id, transcript, language_code, language_probability}`.
 * - TTS: POST JSON `{text, language_code, model=bulbul:v4-flash, speaker, output_audio_codec=wav, pace=1.05, speech_sample_rate=24000}`.
 *   Response JSON `{request_id, audios: [base64, ...]}` with WAV audio by default.
 */
const STT_ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
const TTS_ENDPOINT = 'https://api.sarvam.ai/text-to-speech';
const STT_MODEL = 'saaras:v4';
const TTS_MODEL = 'bulbul:v4-flash';
const MAX_TTS_CHARS = 2500;

/** Our session languages are already the BCP-47 codes Sarvam expects. */
const SARVAM_LANGUAGES: Record<Language, string> = { 'hi-IN': 'hi-IN', 'te-IN': 'te-IN', 'en-IN': 'en-IN' };

/** One documented bulbul:v4-flash persona per language (voices catalog on docs.sarvam.ai). */
const TTS_SPEAKERS: Record<Language, string> = {
  'hi-IN': 'ritu_hi_customer',
  'te-IN': 'kavitha_te_conversation',
  'en-IN': 'simran_en_customer',
};

export type SarvamOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxAudioBytes?: number;
};

export function createSarvamSpeechToText(options: SarvamOptions): SpeechToText {
  const fetchFn = options.fetch ?? fetch;
  return {
    async transcribe(audio: AudioPayload, language: Language): Promise<string> {
      const blob = audioToBlob(audio, SARVAM_AUDIO_MIME_TYPES, options.maxAudioBytes);
      const form = new FormData();
      form.append('file', blob, audioFileName(audio.mimeType));
      form.append('model', STT_MODEL);
      form.append('mode', 'codemix');
      form.append('language_code', SARVAM_LANGUAGES[language]);
      const data = asRecord(await postJson(fetchFn, STT_ENDPOINT, {
        method: 'POST',
        headers: { 'api-subscription-key': options.apiKey },
        body: form,
      }, options.timeoutMs));
      const transcript = data?.transcript;
      if (typeof transcript !== 'string') throw new SpeechError('invalid_response');
      return transcript.trim();
    },
  };
}

export function createSarvamTextToSpeech(options: SarvamOptions): TextToSpeech {
  const fetchFn = options.fetch ?? fetch;
  return {
    async synthesize(text: string, language: Language): Promise<AudioPayload> {
      const value = text.trim();
      if (!value || value.length > MAX_TTS_CHARS) throw new SpeechError('invalid_request');
      const data = asRecord(await postJson(fetchFn, TTS_ENDPOINT, {
        method: 'POST',
        headers: { 'api-subscription-key': options.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: value,
          language_code: SARVAM_LANGUAGES[language],
          model: TTS_MODEL,
          speaker: TTS_SPEAKERS[language],
          output_audio_codec: 'wav',
          pace: 1.05,
          speech_sample_rate: 24000,
        }),
      }, options.timeoutMs));
      const audios = data?.audios;
      if (!Array.isArray(audios) || typeof audios[0] !== 'string' || !audios[0]) {
        throw new SpeechError('invalid_response');
      }
      return { mimeType: 'audio/wav', base64: audios[0] };
    },
  };
}
