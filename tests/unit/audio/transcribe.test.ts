// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpTranscriber } from '@/lib/audio/transcribe';
import type { AudioPayload } from '@/lib/audio/types';

const AUDIO: AudioPayload = { mimeType: 'audio/webm;codecs=opus', base64: 'QUJD' };

function stubFetch(impl: (input: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(impl);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('HttpTranscriber', () => {
  it('posts the audio payload and language to the transcribe route and returns the transcript', async () => {
    const fetchMock = stubFetch(async () => new Response(JSON.stringify({ transcript: 'Ramesh ko 500 udhaar' }), { status: 200 }));
    const result = await new HttpTranscriber().transcribe(AUDIO, 'hi-IN');
    expect(result).toBe('Ramesh ko 500 udhaar');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/voice/transcribe');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ audio: AUDIO, language: 'hi-IN' });
  });

  it('returns an empty transcript as-is so the caller can ask for a repeat', async () => {
    stubFetch(async () => new Response(JSON.stringify({ transcript: '  ' }), { status: 200 }));
    await expect(new HttpTranscriber().transcribe(AUDIO, 'te-IN')).resolves.toBe('  ');
  });

  it('rejects on a non-2xx response', async () => {
    stubFetch(async () => new Response(JSON.stringify({ error: { code: 'not_configured', message: 'nope' } }), { status: 503 }));
    await expect(new HttpTranscriber().transcribe(AUDIO, 'en-IN')).rejects.toThrow('503');
  });

  it('rejects when the network request fails', async () => {
    stubFetch(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(new HttpTranscriber().transcribe(AUDIO, 'hi-IN')).rejects.toThrow();
  });

  it('rejects malformed success bodies instead of trusting them', async () => {
    for (const body of ['not json', JSON.stringify({}), JSON.stringify({ transcript: 42 }), JSON.stringify({ transcript: null })]) {
      stubFetch(async () => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }));
      await expect(new HttpTranscriber().transcribe(AUDIO, 'hi-IN')).rejects.toThrow();
    }
  });
});
