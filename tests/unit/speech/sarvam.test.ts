import { describe, it, expect, vi } from 'vitest';
import { createSarvamSpeechToText, createSarvamTextToSpeech, SpeechError } from '@/modules/speech';

const AUDIO = { mimeType: 'audio/webm;codecs=opus', base64: btoa('fake-audio-bytes') };

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

describe('Sarvam STT client', () => {
  it('posts multipart file, model, codemix mode, and language_code with the subscription key header', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      request_id: 'req-1', transcript: '  Ramesh ko 450 rupaye udhaar diya  ', language_code: 'hi-IN', language_probability: 0.99,
    }));
    const stt = createSarvamSpeechToText({ apiKey: 'sarvam-secret', fetch: fetchFn });
    await expect(stt.transcribe(AUDIO, 'hi-IN')).resolves.toBe('Ramesh ko 450 rupaye udhaar diya');

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.sarvam.ai/speech-to-text');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'api-subscription-key': 'sarvam-secret' });
    const form = init?.body as FormData;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('mode')).toBe('codemix');
    expect(form.get('language_code')).toBe('hi-IN');
    const file = form.get('file') as File;
    expect(file.name).toBe('audio.webm');
    expect(await file.text()).toBe('fake-audio-bytes');
    expect(String(init?.body)).not.toContain('sarvam-secret');
  });

  it.each([
    ['hi-IN', 'hi-IN'], ['te-IN', 'te-IN'], ['en-IN', 'en-IN'],
  ] as const)('maps language %s to language_code %s', async (language, code) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ transcript: 'x' }));
    await createSarvamSpeechToText({ apiKey: 'k', fetch: fetchFn }).transcribe(AUDIO, language);
    expect((fetchFn.mock.calls[0][1]?.body as FormData).get('language_code')).toBe(code);
  });

  it('returns an empty transcript for unintelligible audio instead of throwing', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ transcript: '   ' }));
    await expect(createSarvamSpeechToText({ apiKey: 'k', fetch: fetchFn }).transcribe(AUDIO, 'en-IN')).resolves.toBe('');
  });

  it('throws a typed error without provider text on failure', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('sarvam-secret leaked detail', { status: 500 }));
    const error = await createSarvamSpeechToText({ apiKey: 'sarvam-secret', fetch: fetchFn })
      .transcribe(AUDIO, 'hi-IN').catch(e => e);
    expect(error).toBeInstanceOf(SpeechError);
    expect(error.code).toBe('provider_error');
    expect(String(error.message)).not.toContain('leaked');
    expect(String(error.message)).not.toContain('sarvam-secret');
  });

  it('rejects invalid response shapes', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ transcript: 42 }));
    await expect(createSarvamSpeechToText({ apiKey: 'k', fetch: fetchFn }).transcribe(AUDIO, 'hi-IN'))
      .rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('enforces the audio size cap and mime allowlist before any network call', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const stt = createSarvamSpeechToText({ apiKey: 'k', fetch: fetchFn, maxAudioBytes: 4 });
    await expect(stt.transcribe(AUDIO, 'hi-IN')).rejects.toMatchObject({ code: 'payload_too_large' });
    await expect(stt.transcribe({ mimeType: 'text/plain', base64: 'AAAA' }, 'hi-IN'))
      .rejects.toMatchObject({ code: 'unsupported_media_type' });
    await expect(stt.transcribe({ mimeType: 'audio/webm', base64: 'not base64!' }, 'hi-IN'))
      .rejects.toMatchObject({ code: 'invalid_audio' });
    await expect(stt.transcribe({ mimeType: 'audio/webm', base64: '' }, 'hi-IN'))
      .rejects.toMatchObject({ code: 'invalid_audio' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('times out via AbortController without exposing the key', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('sarvam-secret')));
    }));
    const error = await createSarvamSpeechToText({ apiKey: 'sarvam-secret', fetch: fetchFn, timeoutMs: 5 })
      .transcribe(AUDIO, 'te-IN').catch(e => e);
    expect(error).toMatchObject({ code: 'timeout' });
    expect(JSON.stringify({ message: error.message })).not.toContain('sarvam-secret');
  });
});

describe('Sarvam TTS client', () => {
  it('posts bulbul:v4-flash JSON and returns wav audio from audios[0]', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ request_id: 'r', audios: ['UklGRg=='] }));
    const tts = createSarvamTextToSpeech({ apiKey: 'sarvam-secret', fetch: fetchFn });
    await expect(tts.synthesize('450 rupaye jod diye hain.', 'hi-IN'))
      .resolves.toEqual({ mimeType: 'audio/wav', base64: 'UklGRg==' });

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.sarvam.ai/text-to-speech');
    expect(init?.headers).toMatchObject({ 'api-subscription-key': 'sarvam-secret', 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({
      text: '450 rupaye jod diye hain.',
      language_code: 'hi-IN',
      model: 'bulbul:v4-flash',
      speaker: 'ritu_hi_customer',
      output_audio_codec: 'wav',
      pace: 1.05,
      speech_sample_rate: 24000,
    });
  });

  it.each([
    ['hi-IN', 'ritu_hi_customer'], ['te-IN', 'kavitha_te_conversation'], ['en-IN', 'simran_en_customer'],
  ] as const)('uses a %s speaker for %s', async (language, speaker) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ audios: ['AAAA'] }));
    await createSarvamTextToSpeech({ apiKey: 'k', fetch: fetchFn }).synthesize('hello', language);
    const body = JSON.parse(String(fetchFn.mock.calls[0][1]?.body));
    expect(body.language_code).toBe(language);
    expect(body.speaker).toBe(speaker);
    expect(body.model).toBe('bulbul:v4-flash');
    expect(body.pace).toBe(1.05);
    expect(body.speech_sample_rate).toBe(24000);
  });

  it('rejects empty and overlong text without a network call', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const tts = createSarvamTextToSpeech({ apiKey: 'k', fetch: fetchFn });
    await expect(tts.synthesize('   ', 'en-IN')).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(tts.synthesize('a'.repeat(2501), 'en-IN')).rejects.toMatchObject({ code: 'invalid_request' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('throws a typed error without provider text when synthesis fails', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('secret detail', { status: 503 }));
    const error = await createSarvamTextToSpeech({ apiKey: 'k', fetch: fetchFn }).synthesize('hello', 'en-IN').catch(e => e);
    expect(error).toMatchObject({ code: 'provider_error' });
    expect(error.message).not.toContain('secret detail');
  });
});
