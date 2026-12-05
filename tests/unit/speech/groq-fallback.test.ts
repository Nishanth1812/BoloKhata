import { describe, it, expect, vi } from 'vitest';
import {
  createFallbackSpeechToText, createGroqSpeechToText, createSpeechToText, SpeechError,
} from '@/modules/speech';
import type { SpeechToText } from '@/modules/voice/ports';

const AUDIO = { mimeType: 'audio/ogg', base64: btoa('fake-ogg-bytes') };

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
}

describe('Groq STT client', () => {
  it('posts multipart file with whisper-large-v3-turbo and ISO-639-1 language', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ text: '  Ramesh ko 450  ' }));
    const stt = createGroqSpeechToText({ apiKey: 'groq-secret', fetch: fetchFn });
    await expect(stt.transcribe(AUDIO, 'hi-IN')).resolves.toBe('Ramesh ko 450');

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer groq-secret' });
    const form = init?.body as FormData;
    expect(form.get('model')).toBe('whisper-large-v3-turbo');
    expect(form.get('language')).toBe('hi');
    expect(form.get('response_format')).toBe('json');
    expect((form.get('file') as File).name).toBe('audio.ogg');
  });

  it.each([
    ['hi-IN', 'hi'], ['te-IN', 'te'], ['en-IN', 'en'],
  ] as const)('maps %s to language %s', async (language, code) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ text: 'x' }));
    await createGroqSpeechToText({ apiKey: 'k', fetch: fetchFn }).transcribe(AUDIO, language);
    expect((fetchFn.mock.calls[0][1]?.body as FormData).get('language')).toBe(code);
  });

  it('rejects aif audio that Groq does not support before calling the network', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    await expect(createGroqSpeechToText({ apiKey: 'k', fetch: fetchFn })
      .transcribe({ mimeType: 'audio/aiff', base64: 'AAAA' }, 'en-IN'))
      .rejects.toMatchObject({ code: 'unsupported_media_type' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('fallback composition', () => {
  const failingSarvam: SpeechToText = {
    async transcribe() { throw new SpeechError('provider_error'); },
  };
  let groqCalls = 0;
  const okGroq: SpeechToText = {
    async transcribe() { groqCalls++; return 'from groq'; },
  };

  it('uses Groq when Sarvam fails', async () => {
    const composed = createFallbackSpeechToText(failingSarvam, okGroq);
    await expect(composed.transcribe(AUDIO, 'hi-IN')).resolves.toBe('from groq');
    expect(groqCalls).toBe(1);
  });

  it('uses Groq when Sarvam is unconfigured', async () => {
    const composed = createFallbackSpeechToText(null, okGroq);
    await expect(composed.transcribe(AUDIO, 'te-IN')).resolves.toBe('from groq');
  });

  it('does not call the fallback when Sarvam succeeds, even with an empty transcript', async () => {
    const before = groqCalls;
    const composed = createFallbackSpeechToText({ async transcribe() { return ''; } }, okGroq);
    await expect(composed.transcribe(AUDIO, 'en-IN')).resolves.toBe('');
    expect(groqCalls).toBe(before);
  });

  it('surfaces a typed error when both providers fail, without provider text', async () => {
    const composed = createFallbackSpeechToText(failingSarvam, {
      async transcribe() { throw new SpeechError('timeout'); },
    });
    const error = await composed.transcribe(AUDIO, 'hi-IN').catch(e => e);
    expect(error).toBeInstanceOf(SpeechError);
    expect(error.code).toBe('timeout');
  });

  it('createSpeechToText wires Sarvam failure through to Groq with one injected fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('sarvam down secret', { status: 500 }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Ramesh ko 450 rupaye' }));
    const stt = createSpeechToText({ sarvamApiKey: 'sarvam-key', groqApiKey: 'groq-key', fetch: fetchFn });
    expect(stt).not.toBeNull();
    await expect(stt!.transcribe({ mimeType: 'audio/webm', base64: btoa('bytes') }, 'hi-IN'))
      .resolves.toBe('Ramesh ko 450 rupaye');
    expect(fetchFn.mock.calls.map(call => String(call[0]))).toEqual([
      'https://api.sarvam.ai/speech-to-text',
      'https://api.groq.com/openai/v1/audio/transcriptions',
    ]);
  });

  it('createSpeechToText returns null with no keys and Groq-only works without Sarvam', async () => {
    expect(createSpeechToText({})).toBeNull();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ text: 'only groq' }));
    const stt = createSpeechToText({ groqApiKey: 'groq-key', fetch: fetchFn });
    await expect(stt!.transcribe(AUDIO, 'en-IN')).resolves.toBe('only groq');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toContain('api.groq.com');
  });
});
