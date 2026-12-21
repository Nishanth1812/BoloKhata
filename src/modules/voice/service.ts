import { randomUUID } from 'node:crypto';
import { step, type Effect, type MessageKey, type Session, type State } from '@/modules/conversation';
import type { Intent } from '@/modules/intelligence/intents';
import type { ParseResult } from '@/modules/intelligence/parser';
import type { ParserInput } from '@/modules/intelligence/prompt';
import { formatMessage, UnspeakableNameError } from '@/modules/messages';
import { BalanceLimitExceededError, CustomerNotFoundError, IdempotencyKeyConflictError, RepaymentExceedsBalanceError } from '@/modules/ledger';
import { VoiceError } from './errors';
import { matchCustomers } from './customers';
import type { AudioPayload, CommitCreditResult, Language, TextToSpeech, VoiceStore } from './ports';

export type IntentParser = { parseUtterance(input: ParserInput): Promise<ParseResult> };
export type Reply = { key: MessageKey; text: string };
export type DraftView = {
  customerName: string;
  amountPaise: number;
  priorBalancePaise: number | null;
  isNewCustomer: boolean;
};
export type SessionView = {
  sessionId: string; state: State; version: number; language: Language; transcript: string | null;
  reply: Reply | null; audio: AudioPayload | null; committedTransactionId: string | null;
  draft: DraftView | null;
  balance?: { customerName: string; amountPaise: number }; listenAfterSpeak: boolean;
};
export type VoiceServiceDeps = {
  store: VoiceStore; parser: IntentParser; now?: () => number; newId?: () => string;
  ttlMs?: number; maxAutoRetries?: number; tts?: TextToSpeech;
};

const DEFAULT_TTL_MS = 10 * 60_000;
const DEFAULT_AUTO_RETRIES = 2;
const CLOSED: readonly State[] = ['Completed', 'Cancelled'];
type Balance = { customerName: string; amountPaise: number };
type Ctx = { session: Session; reply: Reply | null; listen: boolean; balance: Balance | null; autoRetries: number };
type AsyncEffect = Exclude<Effect, { type: 'Speak' | 'ListenAfterSpeak' }>;

/** Sessions are created with a supported language, so 'other' (a parser-only value) never reaches storage. */
function languageOf(s: Session): Language {
  if (s.language === 'other') throw new Error('Session has no supported language');
  return s.language;
}

const isUnresolved = (s: Session) => (s.state === 'Saving' || s.state === 'Error') && s.commitKey !== null;
const isDefiniteRejection = (error: unknown) => error instanceof CustomerNotFoundError ||
  error instanceof BalanceLimitExceededError || error instanceof IdempotencyKeyConflictError ||
  error instanceof RepaymentExceedsBalanceError;

/** Confirmation is requested only where the engine can commit or reconcile a commit. */
export function expectsConfirmation(s: Session): ParserInput['expectsConfirmation'] {
  if (s.state === 'AwaitingConfirmation') return 'commit';
  if (isUnresolved(s)) return 'commit';
  if (s.state === 'Clarification' && s.createName) return 'create_customer';
  return null;
}

function renderSpeech(key: MessageKey, params: Record<string, unknown>, language: Language): Reply {
  try {
    return { key, text: formatMessage(key, params, language) };
  } catch (error) {
    if (error instanceof UnspeakableNameError) return { key: 'ask_customer', text: formatMessage('ask_customer', {}, language) };
    throw error;
  }
}

/** Names are checked before the engine sees them, so an unspeakable name can never reach a commit. */
function isSpeakableName(name: string, language: Language): boolean {
  try {
    formatMessage('ask_create_customer', { name }, language);
    return true;
  } catch (error) {
    if (error instanceof UnspeakableNameError) return false;
    throw error;
  }
}

function draftOf(s: Session): DraftView | null {
  if (s.state !== 'AwaitingConfirmation') return null;
  const pending = s.pending;
  if (!pending?.customer || pending.amountPaise === null) return null;
  const isNewCustomer = pending.customer.kind === 'new';
  return {
    customerName: pending.customer.name,
    amountPaise: pending.amountPaise,
    priorBalancePaise: isNewCustomer ? null : pending.priorBalancePaise,
    isNewCustomer,
  };
}

export function createVoiceService(deps: VoiceServiceDeps) {
  const { store, parser } = deps;
  const clock = deps.now ?? Date.now;
  const newId = deps.newId ?? (() => randomUUID());
  const ttlMs = deps.ttlMs ?? DEFAULT_TTL_MS;
  const maxAutoRetries = deps.maxAutoRetries ?? DEFAULT_AUTO_RETRIES;
  const engineDeps = { newKey: newId };

  async function load(workspaceId: string, sessionId: string): Promise<Session> {
    const session = await store.loadSession(workspaceId, sessionId);
    if (!session) throw new VoiceError('session_not_found');
    return session;
  }

  async function view(s: Session, extra: { transcript?: string | null; reply?: Reply | null; listen?: boolean;
    balance?: Balance | null; speak?: boolean } = {}): Promise<SessionView> {
    const committed = s.state === 'Completed' && s.commitKey
      ? await store.findTransactionByKey(s.workspaceId, s.commitKey) : null;
    const reply = extra.reply ?? null;
    let audio: AudioPayload | null = null;
    if (reply && deps.tts && extra.speak) {
      try { audio = await deps.tts.synthesize(reply.text, languageOf(s)); } catch { audio = null; }
    }
    return {
      sessionId: s.id, state: s.state, version: s.version, language: languageOf(s),
      transcript: extra.transcript ?? null, reply, audio, committedTransactionId: committed?.id ?? null,
      draft: draftOf(s),
      ...(extra.balance ? { balance: extra.balance } : {}), listenAfterSpeak: extra.listen ?? false,
    };
  }

  async function persist(ctx: Ctx, next: Session): Promise<void> {
    const expected = ctx.session.version;
    const stored: Session = { ...next, version: next.version > expected ? next.version : expected + 1 };
    const ok = await store.compareAndSetSession(stored.workspaceId, stored.id, expected, stored);
    if (!ok) {
      const current = await store.loadSession(stored.workspaceId, stored.id);
      throw new VoiceError('version_conflict', current ? await view(current) : undefined);
    }
    ctx.session = stored;
  }

  /** Feeds one event to the engine, persists the result before any side effect, then runs effects. */
  async function apply(ctx: Ctx, event: unknown): Promise<void> {
    const result = step(ctx.session, event, clock(), engineDeps);
    await persist(ctx, result.session);
    for (const effect of result.effects) {
      if (effect.type === 'Speak') {
        ctx.reply = renderSpeech(effect.key, effect.params, languageOf(ctx.session));
        ctx.listen = false;
      } else if (effect.type === 'ListenAfterSpeak') {
        ctx.listen = true;
      } else {
        await runAsync(ctx, effect);
        return;
      }
    }
  }

  async function runAsync(ctx: Ctx, effect: AsyncEffect): Promise<void> {
    const workspaceId = ctx.session.workspaceId;
    if (effect.type === 'ResolveCustomer') {
      const match = matchCustomers(await store.listCustomers(workspaceId), effect.name, effect.alias, effect.candidateCustomerIds);
      const result = match.type === 'found'
        ? { type: 'found' as const, customerId: match.customer.id, name: match.customer.name,
          balancePaise: await store.customerBalance(workspaceId, match.customer.id) }
        : match;
      await apply(ctx, { type: 'CustomerResolved', version: ctx.session.version, name: effect.name, result });
    } else if (effect.type === 'GetBalance') {
      const balancePaise = await store.customerBalance(workspaceId, effect.customerId);
      const customerName = ctx.session.balanceCustomerName ?? '';
      await apply(ctx, { type: 'BalanceResult', version: ctx.session.version, customerId: effect.customerId, balancePaise });
      if (ctx.session.state === 'Completed') ctx.balance = { customerName, amountPaise: balancePaise };
    } else {
      await commit(ctx, effect);
    }
  }

  async function commit(ctx: Ctx, effect: Extract<Effect, { type: 'CommitTransaction' }>): Promise<void> {
    const { idempotencyKey, attempt } = effect;
    const customer = effect.customer.kind === 'existing'
      ? { kind: 'existing' as const, customerId: effect.customer.customerId }
      : { kind: 'new' as const, name: effect.customer.name };
    let outcome: CommitCreditResult | 'rejected' | 'uncertain';
    try {
      outcome = await store.commitCredit({ workspaceId: ctx.session.workspaceId, customer, amountPaise: effect.amountPaise, idempotencyKey });
    } catch (error) {
      outcome = isDefiniteRejection(error) ? 'rejected' : 'uncertain';
    }
    if (outcome === 'rejected') {
      await apply(ctx, { type: 'CommitFailed', idempotencyKey, attempt });
      return;
    }
    if (outcome === 'uncertain') {
      await apply(ctx, { type: 'CommitUncertain', idempotencyKey, attempt });
      let status: 'committed' | 'absent';
      try { status = await settleCommit(ctx); } catch { return; }
      if (status === 'absent' && ctx.autoRetries < maxAutoRetries) {
        ctx.autoRetries++;
        await apply(ctx, { type: 'Retry', version: ctx.session.version });
      }
      return;
    }
    await apply(ctx, { type: 'CommitSucceeded', idempotencyKey, attempt, transactionId: outcome.transactionId,
      balancePaise: outcome.balancePaise });
    if (ctx.session.state === 'Completed') {
      ctx.balance = { customerName: ctx.session.pending?.customer?.name ?? '', amountPaise: outcome.balancePaise };
    }
  }

  /**
   * Checks the ledger for the draft's idempotency key. Committed rows are reported to the engine;
   * when absent, the engine is moved to a retryable state so a retry reuses the same key.
   */
  async function settleCommit(ctx: Ctx): Promise<'committed' | 'absent'> {
    const s = ctx.session;
    const key = s.commitKey as string;
    const attempt = s.commitAttempt as number;
    const found = await store.findTransactionByKey(s.workspaceId, key);
    if (found) {
      const balancePaise = await store.customerBalance(s.workspaceId, found.customerId);
      await apply(ctx, { type: 'CommitStatus', idempotencyKey: key, attempt, status: 'committed',
        transactionId: found.id, balancePaise });
      if (ctx.session.state === 'Completed') {
        ctx.balance = { customerName: ctx.session.pending?.customer?.name ?? '', amountPaise: balancePaise };
      }
      return 'committed';
    }
    if (s.commitStatus !== 'not_found') await apply(ctx, { type: 'CommitStatus', idempotencyKey: key, attempt, status: 'not_found' });
    return 'absent';
  }

  async function parse(s: Session, transcript: string): Promise<ParseResult> {
    const pending = s.pending ? { customerName: s.pending.customer?.name ?? null, amountPaise: s.pending.amountPaise } : undefined;
    try {
      return await parser.parseUtterance({ transcript, language: languageOf(s), state: s.state, expectsConfirmation: expectsConfirmation(s), pending });
    } catch {
      return { ok: false, reason: 'network' };
    }
  }

  return {
    async startSession(input: { workspaceId: string; language: Language; provisionWorkspace?: boolean }): Promise<SessionView> {
      const now = clock();
      const base: Session = { id: newId(), workspaceId: input.workspaceId, state: 'Idle', language: input.language,
        version: 0, pending: null, commitKey: null, expiresAt: now + ttlMs };
      const { session } = step(base, { type: 'Activate' }, now, engineDeps);
      await store.transaction(async tx => {
        if (input.provisionWorkspace) await tx.seedWorkspace(input.workspaceId);
        await tx.insertSession(session);
      });
      return view(session, { listen: true });
    },

    async getSession(input: { workspaceId: string; sessionId: string }): Promise<SessionView> {
      const s = await load(input.workspaceId, input.sessionId);
      if (!isUnresolved(s) && !CLOSED.includes(s.state) && clock() >= s.expiresAt) throw new VoiceError('session_expired');
      return view(s);
    },

    async handleTurn(input: { workspaceId: string; sessionId: string; version: number; transcript: string }): Promise<SessionView> {
      const now = clock();
      const loaded = await load(input.workspaceId, input.sessionId);
      if (loaded.version !== input.version) throw new VoiceError('version_conflict', await view(loaded));
      if (CLOSED.includes(loaded.state)) throw new VoiceError('session_closed');
      if (!isUnresolved(loaded) && now >= loaded.expiresAt) throw new VoiceError('session_expired');

      // A process can stop after persisting Processing but before its read-only effect completes.
      // Resume that effect before interpreting another utterance; the caller must hear a fresh readback.
      if (loaded.state === 'Processing') {
        const ctx: Ctx = { session: loaded, reply: null, listen: false, balance: null, autoRetries: 0 };
        if (loaded.resolvingName) {
          await runAsync(ctx, { type: 'ResolveCustomer', name: loaded.resolvingName });
        } else if (loaded.balanceCustomerId) {
          await runAsync(ctx, { type: 'GetBalance', customerId: loaded.balanceCustomerId });
        }
        const reply = ctx.reply ?? renderSpeech('repeat_request', {}, languageOf(ctx.session));
        return view(ctx.session, { transcript: input.transcript, reply, listen: ctx.listen, balance: ctx.balance, speak: true });
      }

      const parsed = await parse(loaded, input.transcript);
      if (!parsed.ok) {
        return view(loaded, { transcript: input.transcript, reply: renderSpeech('repeat_request', {}, languageOf(loaded)), listen: true, speak: true });
      }
      const intent: Intent = parsed.intent;
      if (intent.customer_name !== null && !isSpeakableName(intent.customer_name, languageOf(loaded))) {
        return view(loaded, { transcript: input.transcript, reply: renderSpeech('ask_customer', {}, languageOf(loaded)), listen: true, speak: true });
      }

      const ctx: Ctx = { session: isUnresolved(loaded) ? loaded : { ...loaded, expiresAt: now + ttlMs },
        reply: null, listen: false, balance: null, autoRetries: 0 };
      if (isUnresolved(loaded)) {
        let handled = false;
        try {
          handled = await reconcileAtTurnStart(ctx, intent);
        } catch (error) {
          if (error instanceof VoiceError) throw error;
          return view(loaded, { transcript: input.transcript, reply: renderSpeech('commit_uncertain_retrying', {}, languageOf(loaded)), listen: true, speak: true });
        }
        if (!handled) await apply(ctx, { type: 'UserIntent', version: ctx.session.version, intent });
      } else {
        await apply(ctx, { type: 'UserIntent', version: ctx.session.version, intent });
      }

      const fallback = ctx.reply === null;
      const reply = ctx.reply ?? renderSpeech(isUnresolved(ctx.session) ? 'commit_uncertain_retrying' : 'repeat_request', {}, languageOf(ctx.session));
      return view(ctx.session, { transcript: input.transcript, reply, listen: fallback || ctx.listen, balance: ctx.balance, speak: true });
    },
  };

  /** Returns true when the turn's intent was consumed by reconciliation. */
  async function reconcileAtTurnStart(ctx: Ctx, intent: Intent): Promise<boolean> {
    if (ctx.session.commitKey === null || ctx.session.commitAttempt === undefined) return false;
    if ((await settleCommit(ctx)) === 'committed') return true;
    if (intent.intent === 'confirm_transaction') {
      await apply(ctx, { type: 'Retry', version: ctx.session.version });
      return true;
    }
    return false;
  }
}

export type VoiceService = ReturnType<typeof createVoiceService>;
