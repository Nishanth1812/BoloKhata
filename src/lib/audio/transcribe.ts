import { type AudioPayload, type Language, type VoiceSpeech } from './types';

/**
 * Posts one captured utterance to the server transcription route. Any network failure, non-2xx
 * response or malformed body rejects; the caller treats that the same as hearing nothing.
 */
export class HttpTranscriber implements VoiceSpeech {
  constructor(private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init)) {}

  async transcribe(audio: AudioPayload, language: Language): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchFn('/api/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: { mimeType: audio.mimeType, base64: audio.base64 }, language }),
      });
    } catch {
      throw new Error('transcription request failed');
    }
    if (!response.ok) throw new Error(`transcription request failed (${response.status})`);
    const body: unknown = await response.json().catch(() => null);
    if (typeof body !== 'object' || body === null || !('transcript' in body) || typeof body.transcript !== 'string') {
      throw new Error('transcription response was invalid');
    }
    return body.transcript;
  }
}
