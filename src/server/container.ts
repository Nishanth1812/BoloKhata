import type { PgDatabase } from 'drizzle-orm/pg-core';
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

function makeLimiters(rules: ContainerOverrides['rateLimits']) {
  return {
    session: createRateLimiter(rules?.session ?? DEFAULT_RULES.session),
    turn: createRateLimiter(rules?.turn ?? DEFAULT_RULES.turn),
  };
}

/** Replaces the composition overrides and drops cached services. Used by tests only. */
export function configureContainer(next: ContainerOverrides): void {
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

/** No Postgres driver is chosen yet. Until one is wired here, every database route reports not_configured. */
export function getDb(): Db {
  if (overrides.db) return overrides.db;
  throw new NotConfiguredError('database');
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
