import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { configureContainer, type ContainerOverrides } from '../../src/server/container';
import { intentSchema, type Intent } from '../../src/modules/intelligence/intents';
import { normalize } from '../../src/modules/intelligence/normalize';
import type { ParseResult } from '../../src/modules/intelligence/parser';
import type { ParserInput } from '../../src/modules/intelligence/prompt';
import type { IntentParser } from '../../src/modules/voice/service';
import { POST as startSession } from '../../src/app/api/voice/session/route';
import { POST as turn } from '../../src/app/api/voice/turn/route';
import { GET as getSession } from '../../src/app/api/voice/session/[id]/route';
import { GET as customers } from '../../src/app/api/customers/route';
import { GET as transactions } from '../../src/app/api/transactions/route';

export const SECRET = 'test-workspace-secret-with-more-than-32-chars';
export const START = Date.parse('2026-12-02T10:00:00Z');
export const TTL_MS = 10 * 60_000;

export type Script = Record<string, Partial<Intent> | { fail: Exclude<ParseResult, { ok: true }>['reason'] }>;
export type FakeParser = IntentParser & { inputs: ParserInput[] };

/** Fake transport only. Its output goes through the real intent schema and normalize gate. */
export function fakeParser(script: Script): FakeParser {
  const inputs: ParserInput[] = [];
  return {
    inputs,
    async parseUtterance(input) {
      inputs.push(input);
      const entry = script[input.transcript];
      if (!entry) return { ok: false, reason: 'invalid_output' };
      if ('fail' in entry) return { ok: false, reason: entry.fail };
      const raw = intentSchema.parse({ intent: 'unknown', customer_name: null, amount_paise: null,
        language: input.language, missing_fields: [], ...entry });
      const intent = normalize(raw, input);
      return intent ? { ok: true, intent, model: 'fake' } : { ok: false, reason: 'invalid_output' };
    },
  };
}

export async function createDatabase() {
  const client = new PGlite();
  for (const file of (await readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) {
    await client.exec(await readFile(`drizzle/${file}`, 'utf8'));
  }
  return { client, db: drizzle(client) };
}

export type Harness = Awaited<ReturnType<typeof openHarness>>;
export async function openHarness(script: Script = {}, extra: Partial<ContainerOverrides> = {}) {
  const { client, db } = await createDatabase();
  const clock = { now: START };
  const parser = fakeParser(script);
  const generous = { windowMs: 60_000, max: 1000 };
  const overrides: ContainerOverrides = { db, parser, env: { WORKSPACE_COOKIE_SECRET: SECRET }, now: () => clock.now, rateLimits: { session: generous, turn: generous }, ...extra };
  configureContainer(overrides);
  return { client, db, clock, parser, configure: (next: Partial<ContainerOverrides>) => configureContainer({ ...overrides, ...next }) as void, close: () => client.close() };
}

export type Reply = { status: number; body: any; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
const BASE = 'https://app.example.test';

/** A visitor: holds the workspace cookie issued by session start. */
export class Visitor {
  cookie: string | null = null;
  constructor(readonly base = BASE) {}

  private async send(response: Response): Promise<Reply> {
    return { status: response.status, body: await response.json(), headers: response.headers };
  }
  private withCookie(headers: Record<string, string> = {}, cookie: string | null = this.cookie): Record<string, string> {
    return cookie ? { ...headers, cookie } : headers;
  }
  private json(body: unknown, headers: Record<string, string> = {}): RequestInit {
    return { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) };
  }

  async start(language: 'hi-IN' | 'te-IN' | 'en-IN' = 'hi-IN', opts: { cookie?: string | null; url?: string } = {}): Promise<Reply> {
    const cookie = opts.cookie === undefined ? this.cookie : opts.cookie;
    const reply = await this.send(await startSession(new Request(opts.url ?? `${this.base}/api/voice/session`,
      { ...this.json({ language }), headers: this.withCookie({ 'content-type': 'application/json' }, cookie) })));
    const setCookie = reply.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    return reply;
  }

  async rawStart(init: RequestInit): Promise<Reply> {
    return this.send(await startSession(new Request(`${this.base}/api/voice/session`, init)));
  }

  async turn(sessionId: string, version: number, transcript: string, opts: { cookie?: string | null } = {}): Promise<Reply> {
    const cookie = opts.cookie === undefined ? this.cookie : opts.cookie;
    return this.send(await turn(new Request(`${this.base}/api/voice/turn`,
      { ...this.json({ sessionId, version, transcript }), headers: this.withCookie({ 'content-type': 'application/json' }, cookie) })));
  }

  async rawTurn(init: RequestInit): Promise<Reply> {
    const headers = { ...(init.headers as Record<string, string> | undefined), ...(this.cookie ? { cookie: this.cookie } : {}) };
    return this.send(await turn(new Request(`${this.base}/api/voice/turn`, { ...init, headers })));
  }

  async session(sessionId: string, opts: { cookie?: string | null } = {}): Promise<Reply> {
    const cookie = opts.cookie === undefined ? this.cookie : opts.cookie;
    return this.send(await getSession(new Request(`${this.base}/api/voice/session/${sessionId}`, { headers: this.withCookie({}, cookie) }),
      { params: Promise.resolve({ id: sessionId }) }));
  }

  async customers(opts: { cookie?: string | null; query?: string } = {}): Promise<Reply> {
    const cookie = opts.cookie === undefined ? this.cookie : opts.cookie;
    return this.send(await customers(new Request(`${this.base}/api/customers${opts.query ?? ''}`, { headers: this.withCookie({}, cookie) })));
  }

  async transactions(query = '', opts: { cookie?: string | null } = {}): Promise<Reply> {
    const cookie = opts.cookie === undefined ? this.cookie : opts.cookie;
    return this.send(await transactions(new Request(`${this.base}/api/transactions${query}`, { headers: this.withCookie({}, cookie) })));
  }
}

export { resetContainer } from '../../src/server/container';
