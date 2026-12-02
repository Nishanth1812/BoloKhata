import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { transactions } from '../../src/db/schema';
import { CustomerNotFoundError } from '../../src/modules/ledger';
import { resetContainer } from '../../src/server/container';
import { openHarness, START, TTL_MS, Visitor, type Harness, type Script } from './harness';

const FAILURES = ['rate_limited', 'timeout', 'network', 'invalid_output', 'unauthorized', 'transcript_too_long', 'empty_transcript'] as const;
const script: Script = {
  'Ramesh ko 450 rupaye udhaar diya': { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 45000, language: 'hi-IN' },
  'haan': { intent: 'confirm_transaction', language: 'hi-IN' },
  'cancel': { intent: 'cancel_transaction', language: 'hi-IN' },
  '!!!': { intent: 'record_credit', customer_name: '!!!', amount_paise: 5000, language: 'hi-IN' },
  'Mohan ko 100 rupaye diye': { intent: 'record_credit', customer_name: 'Mohan', amount_paise: 10000, language: 'hi-IN' },
  'Ramesh ka balance kya hai': { intent: 'get_balance', customer_name: 'Ramesh', language: 'hi-IN' },
  ...Object.fromEntries(FAILURES.map(reason => [`fail ${reason}`, { fail: reason }])),
};

let h: Harness;
beforeAll(async () => { h = await openHarness(script); });
afterAll(async () => { resetContainer(); await h.close(); });

const workspaceOf = (v: Visitor) => v.cookie!.split('=')[1].split('.')[0];
const rowsFor = async (workspaceId: string) => h.db.select().from(transactions).where(eq(transactions.workspaceId, workspaceId));
const reset = () => h.configure({});

/** Starts a visitor and drafts a Ramesh credit, leaving the session awaiting confirmation. */
async function drafted(): Promise<{ v: Visitor; id: string; version: number; workspaceId: string; before: number }> {
  const v = new Visitor();
  const started = await v.start('hi-IN');
  const workspaceId = workspaceOf(v);
  const asked = await v.turn(started.body.sessionId, started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
  expect(asked.body.state).toBe('AwaitingConfirmation');
  return { v, id: started.body.sessionId, version: asked.body.version, workspaceId, before: (await rowsFor(workspaceId)).length };
}

describe('parser failures', () => {
  it.each(FAILURES)('answers %s with a repeat and writes nothing', async reason => {
    const { v, id, version, workspaceId, before } = await drafted();
    const failed = await v.turn(id, version, `fail ${reason}`);
    expect(failed.status).toBe(200);
    expect(failed.body).toMatchObject({ state: 'AwaitingConfirmation', version, reply: { key: 'repeat_request' }, committedTransactionId: null });
    expect(await rowsFor(workspaceId)).toHaveLength(before);
    const done = await v.turn(id, version, 'haan');
    expect(done.body.state).toBe('Completed');
    expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
  });
});

describe('unspeakable names', () => {
  it('reprompts without altering the name or committing with it', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const before = (await rowsFor(workspaceId)).length;
    const reprompt = await v.turn(started.body.sessionId, started.body.version, '!!!');
    expect(reprompt.body).toMatchObject({ state: 'Listening', version: started.body.version, reply: { key: 'ask_customer' } });
    expect(reprompt.body.reply.text).not.toContain('!!!');
    expect((await v.customers()).body.customers.some((c: { name: string }) => c.name.includes('!'))).toBe(false);
    expect(await rowsFor(workspaceId)).toHaveLength(before);
    const next = await v.turn(started.body.sessionId, reprompt.body.version, 'Mohan ko 100 rupaye diye');
    expect(next.body).toMatchObject({ state: 'Clarification', reply: { key: 'ask_create_customer' } });
  });
});

describe('uncertain and failed commits', () => {
  it('does not acknowledge cancellation while an earlier commit can still complete', async () => {
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    h.configure({ wrapStore: store => ({ ...store, commitCredit: async input => {
      entered(); await gate; return store.commitCredit(input);
    } }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const pending = v.turn(id, version, 'haan');
      await started;
      const current = await v.session(id);
      const cancelled = await v.turn(id, current.body.version, 'cancel');
      expect(cancelled.body.state).not.toBe('Cancelled');
      expect(cancelled.body.reply.key).not.toBe('cancelled');
      release();
      await pending;
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
      const recovery = await v.session(id);
      expect(recovery.body.state).not.toBe('Cancelled');
    } finally { release(); reset(); }
  });

  it('resumes customer resolution after a transient lookup failure', async () => {
    let fail = true;
    h.configure({ wrapStore: store => ({ ...store, listCustomers: async ws => {
      if (fail) { fail = false; throw new Error('temporary'); }
      return store.listCustomers(ws);
    } }) });
    try {
      const v = new Visitor();
      const started = await v.start('hi-IN');
      expect((await v.turn(started.body.sessionId, started.body.version, 'Ramesh ko 450 rupaye udhaar diya')).status).toBe(500);
      const current = await v.session(started.body.sessionId);
      const recovered = await v.turn(started.body.sessionId, current.body.version, 'haan');
      expect(recovered.body).toMatchObject({ state: 'AwaitingConfirmation', reply: { key: 'readback' } });
    } finally { reset(); }
  });

  it('reports a committed row verified after an error that followed the write', async () => {
    let armed = true;
    h.configure({ wrapStore: store => ({ ...store, commitCredit: async input => {
      const result = await store.commitCredit(input);
      if (armed) { armed = false; throw new Error('driver connection lost after commit'); }
      return result;
    } }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const done = await v.turn(id, version, 'haan');
      expect(done.status).toBe(200);
      expect(done.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
      const rows = await rowsFor(workspaceId);
      expect(rows).toHaveLength(before + 1);
      expect(done.body.committedTransactionId).toBe(rows.find(r => r.id === done.body.committedTransactionId)?.id);
      expect(done.body.balance).toEqual({ customerName: 'Ramesh', amountPaise: 125000 });
    } finally { reset(); }
  });

  it('retries an uncertain commit with the same key only after confirming it was absent', async () => {
    let armed = true;
    let attempts = 0;
    h.configure({ wrapStore: store => ({ ...store, commitCredit: async input => {
      attempts++;
      if (armed) { armed = false; throw new Error('timeout before write'); }
      return store.commitCredit(input);
    } }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const done = await v.turn(id, version, 'haan');
      expect(done.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
      expect(attempts).toBe(2);
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
    } finally { reset(); }
  });

  it('says it is not sure when the status check itself fails, then resolves on the next confirmation', async () => {
    let commitFails = true;
    let statusFails = true;
    h.configure({ wrapStore: store => ({ ...store,
      commitCredit: async input => {
        if (commitFails) { commitFails = false; throw new Error('network'); }
        return store.commitCredit(input);
      },
      findTransactionByKey: async (ws, key) => {
        if (statusFails) throw new Error('status unavailable');
        return store.findTransactionByKey(ws, key);
      },
    }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const unsure = await v.turn(id, version, 'haan');
      expect(unsure.status).toBe(200);
      expect(unsure.body).toMatchObject({ state: 'Error', reply: { key: 'commit_uncertain_retrying' } });
      expect(await rowsFor(workspaceId)).toHaveLength(before);
      statusFails = false;
      const resolved = await v.turn(id, unsure.body.version, 'haan');
      expect(resolved.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
    } finally { reset(); }
  });

  it('does not retry on speech that is not a confirmation after a failed commit', async () => {
    let reject = true;
    h.configure({ wrapStore: store => ({ ...store, commitCredit: async input => {
      if (reject) { reject = false; throw new CustomerNotFoundError(); }
      return store.commitCredit(input);
    } }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const failed = await v.turn(id, version, 'haan');
      expect(failed.body).toMatchObject({ state: 'Error', reply: { key: 'commit_failed' } });
      const other = await v.turn(id, failed.body.version, 'Ramesh ka balance kya hai');
      expect(other.body.state).toBe('Error');
      expect(other.body.reply.key).not.toBe('committed');
      expect(await rowsFor(workspaceId)).toHaveLength(before);
      const retried = await v.turn(id, other.body.version, 'haan');
      expect(retried.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
    } finally { reset(); }
  });

  it('reports a definite rejection and only retries after an explicit new confirmation', async () => {
    let reject = true;
    h.configure({ wrapStore: store => ({ ...store, commitCredit: async input => {
      if (reject) { reject = false; throw new CustomerNotFoundError(); }
      return store.commitCredit(input);
    } }) });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const failed = await v.turn(id, version, 'haan');
      expect(failed.body).toMatchObject({ state: 'Error', reply: { key: 'commit_failed' } });
      expect(await rowsFor(workspaceId)).toHaveLength(before);
      const retried = await v.turn(id, failed.body.version, 'haan');
      expect(retried.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
    } finally { reset(); }
  });
});

describe('expiry and version checks', () => {
  it('rejects a stale version without writing', async () => {
    const { v, id, version, workspaceId, before } = await drafted();
    const stale = await v.turn(id, version - 1, 'haan');
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('version_conflict');
    expect(stale.body.session).toMatchObject({ sessionId: id, state: 'AwaitingConfirmation', version });
    expect(await rowsFor(workspaceId)).toHaveLength(before);
  });

  it('lets exactly one of two concurrent confirmations apply', async () => {
    const { v, id, version, workspaceId, before } = await drafted();
    const [a, b] = await Promise.all([v.turn(id, version, 'haan'), v.turn(id, version, 'haan')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
  });

  it('rejects an expired session on turns and reads, and writes nothing', async () => {
    const { v, id, version, workspaceId, before } = await drafted();
    h.clock.now = START + TTL_MS + 1000;
    try {
      const late = await v.turn(id, version, 'haan');
      expect(late.status).toBe(410);
      expect(late.body.error.code).toBe('session_expired');
      expect((await v.session(id)).status).toBe(410);
      expect(await rowsFor(workspaceId)).toHaveLength(before);
    } finally { h.clock.now = START; }
  });

  it('keeps an active session alive while turns arrive inside the window', async () => {
    const { v, id, version } = await drafted();
    h.clock.now = START + TTL_MS - 1000;
    try {
      const alive = await v.turn(id, version, 'haan');
      expect(alive.status).toBe(200);
    } finally { h.clock.now = START; }
  });
});

describe('workspace isolation', () => {
  it('makes a session unusable from another workspace and never leaks listings', async () => {
    const a = new Visitor();
    const aStarted = await a.start('hi-IN');
    const b = new Visitor();
    await b.start('hi-IN');
    const aWorkspace = workspaceOf(a);
    const bWorkspace = workspaceOf(b);
    expect(aWorkspace).not.toBe(bWorkspace);

    const crossTurn = await b.turn(aStarted.body.sessionId, aStarted.body.version, 'Mohan ko 100 rupaye diye');
    expect(crossTurn.status).toBe(404);
    expect((await b.session(aStarted.body.sessionId)).status).toBe(404);

    const aAsked = await a.turn(aStarted.body.sessionId, aStarted.body.version, 'Mohan ko 100 rupaye diye');
    const aReadback = await a.turn(aStarted.body.sessionId, aAsked.body.version, 'haan');
    const aDone = await a.turn(aStarted.body.sessionId, aReadback.body.version, 'haan');
    expect(aDone.body.state).toBe('Completed');
    const bCustomers = (await b.customers()).body.customers as { name: string }[];
    expect(bCustomers.map(c => c.name)).not.toContain('Mohan');
    expect((await b.transactions()).body.transactions.every((t: { customerName: string }) => t.customerName !== 'Mohan')).toBe(true);
    expect((await rowsFor(bWorkspace)).some(r => r.amountPaise === BigInt(10000))).toBe(false);
    expect((await rowsFor(aWorkspace)).some(r => r.amountPaise === BigInt(10000))).toBe(true);
    expect((await a.customers()).body.customers.map((c: { name: string }) => c.name)).toContain('Mohan');
  });
});

describe('cookie and secret handling', () => {
  it('returns 401 for missing, tampered and foreign cookies', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const real = v.cookie!;
    const [name, value] = real.split('=');
    const [id, sig] = value.split('.');
    const tampered = `${name}=${id.replace(/.$/, c => (c === '0' ? '1' : '0'))}.${sig}`;
    const forged = `${name}=${id}.${'A'.repeat(sig.length)}`;
    for (const cookie of [null, tampered, forged, 'bk_workspace=not-a-uuid.x', 'other=1']) {
      expect((await v.turn(started.body.sessionId, 0, 'haan', { cookie })).status).toBe(401);
      expect((await v.customers({ cookie })).status).toBe(401);
      expect((await v.transactions('', { cookie })).status).toBe(401);
      expect((await v.session(started.body.sessionId, { cookie })).status).toBe(401);
    }
  });

  it('fails closed with 503 when the workspace secret is missing or too short', async () => {
    const v = new Visitor();
    await v.start('hi-IN');
    for (const env of [{}, { WORKSPACE_COOKIE_SECRET: 'short' }]) {
      h.configure({ env });
      try {
        expect((await new Visitor().start('hi-IN')).status).toBe(503);
        const turnRes = await v.turn('00000000-0000-4000-8000-000000000000', 0, 'haan');
        expect(turnRes.status).toBe(503);
        expect(turnRes.body.error.code).toBe('not_configured');
        expect((await v.customers()).status).toBe(503);
      } finally { reset(); }
    }
  });

  it('returns 503 not_configured when no database is wired', async () => {
    h.configure({ db: undefined });
    try {
      const v = new Visitor();
      const res = await v.start('hi-IN');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: { code: 'not_configured', message: 'Service is not configured.' } });
    } finally { reset(); }
  });

  it('sets the cookie httpOnly and SameSite=Lax, Secure except on localhost', async () => {
    const remote = await new Visitor().start('hi-IN');
    expect(remote.headers.get('set-cookie')).toMatch(/HttpOnly/);
    expect(remote.headers.get('set-cookie')).toMatch(/SameSite=Lax/);
    expect(remote.headers.get('set-cookie')).toMatch(/Secure/);
    const local = await new Visitor().start('hi-IN', { url: 'http://localhost:3000/api/voice/session' });
    expect(local.headers.get('set-cookie')).not.toMatch(/Secure/);
    expect(local.headers.get('set-cookie')).toMatch(/HttpOnly/);
  });

  it('ignores a workspace id supplied in the body, query or headers', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const other = new Visitor();
    const otherStarted = await other.start('hi-IN');
    const res = await v.rawTurn({ method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceOf(other) },
      body: JSON.stringify({ sessionId: otherStarted.body.sessionId, version: 0, transcript: 'haan', workspaceId: workspaceOf(other) }) });
    expect(res.status).toBe(400);
    expect((await v.turn(otherStarted.body.sessionId, 0, 'haan')).status).toBe(404);
    expect((await v.customers({ query: `?workspaceId=${workspaceOf(other)}` })).status).toBe(400);
    expect(started.status).toBe(201);
  });
});

describe('request hardening', () => {
  const turnOf = (body: string, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    ({ method: 'POST', headers, body });

  it('rejects oversized bodies before parsing, declared or streamed', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const big = JSON.stringify({ sessionId: started.body.sessionId, version: 0, transcript: 'x'.repeat(9000) });
    expect((await v.rawTurn(turnOf(big, { 'content-type': 'application/json', 'content-length': String(big.length) }))).status).toBe(413);
    const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(big)); controller.close(); } });
    const streamed = await v.rawTurn({ method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
    expect(streamed.status).toBe(413);
  });

  it('rejects malformed, unknown-key, mistyped and non-JSON bodies', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const id = started.body.sessionId;
    const cases: [string, Record<string, string>][] = [
      ['{not json', { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: 0, transcript: 'haan', extra: 1 }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: '0', transcript: 'haan' }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: 'not-a-uuid', version: 0, transcript: 'haan' }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: -1, transcript: 'haan' }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: 0, transcript: '' }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: 0, transcript: 'x'.repeat(501) }), { 'content-type': 'application/json' }],
      [JSON.stringify({ sessionId: id, version: 0, transcript: 'haan' }), { 'content-type': 'text/plain' }],
    ];
    for (const [body, headers] of cases) {
      const res = await v.rawTurn(turnOf(body, headers));
      expect([400, 415]).toContain(res.status);
      expect(res.body.error.code).toMatch(/invalid|unsupported/);
    }
  });

  it('rejects session starts with an unknown key or an unsupported language', async () => {
    const v = new Visitor();
    const unknownKey = await v.rawStart({ method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ language: 'hi-IN', workspaceId: 'x' }) });
    expect(unknownKey.status).toBe(400);
    const language = await v.rawStart({ method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ language: 'fr-FR' }) });
    expect(language.status).toBe(400);
  });

  it('rate limits turns per workspace and starts per client address', async () => {
    h.configure({ rateLimits: { turn: { windowMs: 60_000, max: 2 }, session: { windowMs: 60_000, max: 1 } } });
    try {
      const v = new Visitor();
      const started = await v.start('hi-IN', { url: 'https://app.example.test/api/voice/session' });
      const id = started.body.sessionId;
      expect((await v.turn(id, 0, 'haan')).status).not.toBe(429);
      expect((await v.turn(id, 0, 'haan')).status).not.toBe(429);
      const limited = await v.turn(id, 0, 'haan');
      expect(limited.status).toBe(429);
      expect(limited.body.error.code).toBe('rate_limited');
      const second = await new Visitor().start('hi-IN');
      expect(second.status).toBe(429);
    } finally { reset(); }
  });

  it('never returns stack traces, provider or database text', async () => {
    h.configure({ wrapStore: store => ({ ...store, loadSession: async () => {
      throw new Error('password=hunter2 pg: relation "voice_sessions" failed\n    at stack.ts:1:1');
    } }) });
    try {
      const v = new Visitor();
      const started = await new Visitor().start('hi-IN');
      const res = await v.turn(started.body.sessionId, 0, 'haan', { cookie: started.headers.get('set-cookie')!.split(';')[0] });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } });
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/hunter2|voice_sessions|stack|\bat\b/);
    } finally { reset(); }
  });
});

describe('text to speech is best effort', () => {
  it('keeps a committed transaction when synthesis fails', async () => {
    h.configure({ tts: { synthesize: async () => { throw new Error('tts provider down'); } } });
    try {
      const { v, id, version, workspaceId, before } = await drafted();
      const done = await v.turn(id, version, 'haan');
      expect(done.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' }, audio: null });
      expect(await rowsFor(workspaceId)).toHaveLength(before + 1);
    } finally { reset(); }
  });

  it('returns synthesized audio when the port succeeds', async () => {
    h.configure({ tts: { synthesize: async () => ({ mimeType: 'audio/mpeg', base64: 'AAAA' }) } });
    try {
      const { v, id, version } = await drafted();
      const done = await v.turn(id, version, 'haan');
      expect(done.body.audio).toEqual({ mimeType: 'audio/mpeg', base64: 'AAAA' });
    } finally { reset(); }
  });
});
