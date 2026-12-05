import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { createIntentParser } from '@/modules/intelligence/parser';
import { createVoiceService, type IntentParser, type VoiceService } from '@/modules/voice/service';
import type { TextToSpeech, VoiceStore } from '@/modules/voice/ports';
import { createVoiceStore } from '@/db/voice-store';
import { createLedgerQueries } from '@/db/ledger-queries';
import { NotConfiguredError } from './errors';
import { createRateLimiter, type RateLimitRule } from './rate-limit';

type Db = PgDatabase<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type ContainerOverrides = {
  db?: Db;
  parser?: IntentParser;
  env?: Record<string, string | undefined>;
  now?: () => number;
  newId?: () => string;
  ttlMs?: number;
  tts?: TextToSpeech;
  rateLimits?: { session?: RateLimitRule; turn?: RateLimitRule };
  /** Test seam for fault injection around the store (for example an uncertain commit). */
  wrapStore?: (store: VoiceStore) => VoiceStore;
};

const DEFAULT_RULES = {
  session: { windowMs: 60_000, max: 10 },
  turn: { windowMs: 60_000, max: 30 },
};
const MIN_SECRET_LENGTH = 32;

let overrides: ContainerOverrides = {};
let built: { service: VoiceService; queries: ReturnType<typeof createLedgerQueries> } | null = null;
let limiters = makeLimiters({});
/** Real DATABASE_URL pool, built lazily on first use (never at import) and dropped when overrides change. */
let pooledDb: { url: string; db: Db; pool: Pool } | null = null;

function dropPooledDb(): void {
  if (!pooledDb) return;
  const { pool } = pooledDb;
  pooledDb = null;
  void pool.end().catch(() => undefined);
}

function makeLimiters(rules: ContainerOverrides['rateLimits']) {
  return {
    session: createRateLimiter(rules?.session ?? DEFAULT_RULES.session),
    turn: createRateLimiter(rules?.turn ?? DEFAULT_RULES.turn),
  };
}

/** Replaces the composition overrides and drops cached services. Used by tests only. */
export function configureContainer(next: ContainerOverrides): void {
  dropPooledDb();
  overrides = next;
  built = null;
  limiters = makeLimiters(next.rateLimits);
}

export function resetContainer(): void {
  configureContainer({});
}

function env(name: string): string | undefined {
  return (overrides.env ?? process.env)[name];
}

/**
 * Test override wins. Otherwise build (once, lazily) a small node-postgres pool
 * for serverless use. `new Pool` opens no connection until the first query.
 */
export function getDb(): Db {
  if (overrides.db) return overrides.db;
  const url = env('DATABASE_URL');
  if (!url) throw new NotConfiguredError('database');
  if (pooledDb?.url === url) return pooledDb.db;
  dropPooledDb();
  const pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  pooledDb = { url, db: drizzle(pool), pool };
  return pooledDb.db;
}

export function getParser(): IntentParser {
  if (overrides.parser) return overrides.parser;
  const apiKey = env('OPENROUTER_API_KEY');
  if (!apiKey) throw new NotConfiguredError('parser');
  return createIntentParser({ apiKey });
}

export function getWorkspaceSecret(): string {
  const secret = env('WORKSPACE_COOKIE_SECRET');
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new NotConfiguredError('workspace_secret');
  return secret;
}

function build() {
  if (built) return built;
  const db = getDb();
  const parser = getParser();
  const now = overrides.now ? () => new Date(overrides.now!()) : undefined;
  const base = createVoiceStore(db, { now, newId: overrides.newId });
  const store = overrides.wrapStore ? overrides.wrapStore(base) : base;
  built = {
    service: createVoiceService({ store, parser, now: overrides.now, newId: overrides.newId, ttlMs: overrides.ttlMs, tts: overrides.tts }),
    queries: createLedgerQueries(db),
  };
  return built;
}

export function getVoiceService(): VoiceService {
  return build().service;
}

export function getLedgerQueries() {
  return build().queries;
}

export function getLimiters() {
  return limiters;
}
