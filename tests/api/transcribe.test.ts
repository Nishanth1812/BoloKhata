import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureContainer, resetContainer } from '../../src/server/container';
import { POST as transcribe } from '../../src/app/api/voice/transcribe/route';
import { newWorkspaceId, workspaceCookie } from '../../src/server/workspace';
import { createSarvamTextToSpeech, SpeechError } from '../../src/modules/speech';
import type { SpeechToText } from '../../src/modules/voice/ports';
import { openHarness, Visitor, type Harness, type Script } from './harness';

const SECRET = 'test-workspace-secret-with-more-than-32-chars';
const BASE = 'https://app.example.test/api/voice/transcribe';
const AUDIO = { mimeType: 'audio/webm;codecs=opus', base64: btoa('fake-audio-bytes') };

function cookieHeader(): string {
  return workspaceCookie(newWorkspaceId(), SECRET, BASE).split(';')[0];
}

function request(body: unknown, opts: { cookie?: string | null; raw?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const cookie = opts.cookie === undefined ? cookieHeader() : opts.cookie;
  if (cookie) headers.cookie = cookie;
  return new Request(BASE, { method: 'POST', headers, body: opts.raw ?? JSON.stringify(body) });
}

const fakeStt = (value = 'Ramesh ko 450 rupaye udhaar diya'): SpeechToText => ({
  async transcribe() { return value; },
});

describe('POST /api/voice/transcribe', () => {
  beforeEach(() => {
    configureContainer({ env: { WORKSPACE_COOKIE_SECRET: SECRET }, stt: fakeStt() });
  });
  afterAll(() => resetContainer());

  it('transcribes valid audio for a workspace cookie holder', async () => {
    const res = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: 'Ramesh ko 450 rupaye udhaar diya' });
  });

  it('returns an empty transcript for unintelligible audio', async () => {
    configureContainer({ env: { WORKSPACE_COOKIE_SECRET: SECRET }, stt: fakeStt('') });
    const res = await transcribe(request({ audio: AUDIO, language: 'te-IN' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: '' });
  });

  it('passes the audio and language through unchanged', async () => {
    const seen: unknown[] = [];
    configureContainer({
      env: { WORKSPACE_COOKIE_SECRET: SECRET },
      stt: { async transcribe(audio, language) { seen.push(audio, language); return 'ok'; } },
    });
    const res = await transcribe(request({ audio: AUDIO, language: 'en-IN' }));
    expect(res.status).toBe(200);
    expect(seen).toEqual([AUDIO, 'en-IN']);
  });

  it('rejects requests without a valid workspace cookie', async () => {
    const missing = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }, { cookie: null }));
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ error: { code: 'unauthorized' } });

    const tampered = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }, { cookie: 'bk_workspace=tampered.value' }));
    expect(tampered.status).toBe(401);
  });

  it('rejects unknown keys at every level', async () => {
    const top = await transcribe(request({ audio: AUDIO, language: 'hi-IN', extra: true }));
    expect(top.status).toBe(400);
    const nested = await transcribe(request({ audio: { ...AUDIO, extra: 'x' }, language: 'hi-IN' }));
    expect(nested.status).toBe(400);
    expect(await nested.json()).toMatchObject({ error: { code: 'invalid_request' } });
  });

  it('rejects wrong mime types, bad base64, and unsupported languages', async () => {
    const bodies = [
      { audio: { mimeType: 'text/plain', base64: AUDIO.base64 }, language: 'hi-IN' },
      { audio: { mimeType: 'audio/webm', base64: 'not base64!' }, language: 'hi-IN' },
      { audio: { mimeType: 'audio/webm', base64: '' }, language: 'hi-IN' },
      { audio: AUDIO, language: 'fr-FR' },
      { audio: AUDIO },
      { language: 'hi-IN' },
    ];
    for (const body of bodies) {
      const res = await transcribe(request(body));
      expect(res.status).toBe(400);
    }
  });

  it('rejects audio over the decoded size cap', async () => {
    // ~1.1 MiB of bytes encodes above the 1 MiB cap but under the raw body limit.
    const big = btoa('x'.repeat(1_100_000));
    const res = await transcribe(request({ audio: { mimeType: 'audio/webm', base64: big }, language: 'hi-IN' }));
    expect(res.status).toBe(400);
  });

  it('rejects bodies over the transcribe body limit with 413', async () => {
    const huge = btoa('x'.repeat(1_300_000)); // encodes beyond the 1.5 MB body limit
    const res = await transcribe(request({ audio: { mimeType: 'audio/webm', base64: huge }, language: 'hi-IN' }));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: { code: 'payload_too_large' } });
  });

  it('rejects non-JSON content types and malformed JSON', async () => {
    const text = await transcribe(new Request(BASE, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', cookie: cookieHeader() },
      body: 'hello',
    }));
    expect(text.status).toBe(415);

    const bad = await transcribe(request(null, { raw: '{nope' }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: 'invalid_json' } });
  });

  it('returns 503 not_configured when no speech keys are configured', async () => {
    configureContainer({ env: { WORKSPACE_COOKIE_SECRET: SECRET } });
    const res = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'not_configured' } });
  });

  it('maps provider failures to a fixed 502 without provider text', async () => {
    configureContainer({
      env: { WORKSPACE_COOKIE_SECRET: SECRET },
      stt: { async transcribe() { throw new SpeechError('provider_error'); } },
    });
    const res = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }));
    expect(res.status).toBe(502);
    const text = JSON.stringify(await res.json());
    expect(JSON.parse(text)).toEqual({
      error: { code: 'speech_provider_error', message: 'Speech transcription failed. Please try again.' },
    });
  });

  it('rate limits transcribe calls per workspace', async () => {
    configureContainer({
      env: { WORKSPACE_COOKIE_SECRET: SECRET },
      stt: fakeStt('ok'),
      rateLimits: { transcribe: { windowMs: 60_000, max: 1 } },
    });
    const cookie = cookieHeader();
    const first = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }, { cookie }));
    expect(first.status).toBe(200);
    const second = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }, { cookie }));
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({ error: { code: 'rate_limited' } });
  });

  it('wires env keys through the injected fetch (Sarvam shaping end to end)', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      request_id: 'r', transcript: 'wire transcript', language_code: 'hi-IN', language_probability: 1,
    }), { status: 200 }));
    configureContainer({
      env: { WORKSPACE_COOKIE_SECRET: SECRET, SARVAM_API_KEY: 'sarvam-key' },
      speechFetch: fetchFn,
    });
    const res = await transcribe(request({ audio: AUDIO, language: 'hi-IN' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: 'wire transcript' });
    expect(String(fetchFn.mock.calls[0][0])).toBe('https://api.sarvam.ai/speech-to-text');
  });
});

describe('Sarvam TTS failure leaves the commit intact', () => {
  const script: Script = {
    'Ramesh ko 450 rupaye udhaar diya': { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 45000, language: 'hi-IN' },
    'haan': { intent: 'confirm_transaction', language: 'hi-IN' },
  };
  let h: Harness;
  afterAll(async () => { resetContainer(); await h.close(); });

  it('commits exactly once and reports audio null when synthesis fails', async () => {
    h = await openHarness(script);
    const failingFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('provider secret detail', { status: 500 }));
    h.configure({ tts: createSarvamTextToSpeech({ apiKey: 'sarvam-key', fetch: failingFetch }) });
    try {
      const v = new Visitor();
      const started = await v.start('hi-IN');
      const asked = await v.turn(started.body.sessionId, started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
      expect(asked.body.state).toBe('AwaitingConfirmation');
      const before = (await v.transactions()).body.transactions.length;

      const done = await v.turn(asked.body.sessionId, asked.body.version, 'haan');
      expect(done.body.state).toBe('Completed');
      expect(done.body.reply).toMatchObject({ key: 'committed' });
      expect(done.body.audio).toBeNull();
      expect(done.body.committedTransactionId).toBeTruthy();
      expect(JSON.stringify(done.body)).not.toContain('provider secret detail');
      expect((await v.transactions()).body.transactions.length).toBe(before + 1);
      expect(failingFetch).toHaveBeenCalled();
      expect(String(failingFetch.mock.calls[0][0])).toBe('https://api.sarvam.ai/text-to-speech');
    } finally {
      h.configure({});
    }
  });
});
