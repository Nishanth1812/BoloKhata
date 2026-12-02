import { z } from 'zod';
import { parseIntent, type Intent } from '@/modules/intelligence/intents';
import { MAX_AMOUNT_PAISE } from '@/modules/ledger/money';

export type State = 'Idle' | 'Listening' | 'Processing' | 'Clarification' | 'AwaitingConfirmation' |
  'Saving' | 'Completed' | 'Cancelled' | 'Error';
export type Customer = { kind: 'existing'; customerId: string; name: string } | { kind: 'new'; name: string };
export type PendingTransaction = {
  customer: Customer | null;
  amountPaise: number | null;
  priorBalancePaise: number | null;
};
type Candidate = { customerId: string; alias: string };
export type Session = {
  id: string; workspaceId: string; state: State; language: Intent['language']; version: number;
  pending: PendingTransaction | null; commitKey: string | null; expiresAt: number;
  operation?: 'credit' | 'balance'; resolvingName?: string; createName?: string; correction?: boolean;
  ambiguity?: { name: string; candidates: Candidate[] }; balanceCustomerId?: string; balanceCustomerName?: string;
  commitStatus?: 'inflight' | 'retryable' | 'not_found'; commitAttempt?: number;
};
const text = z.string().min(1);
const version = z.number().int().nonnegative();
const attempt = z.number().int().positive().safe();
const balance = z.number().int().safe();
const candidate = z.object({ customerId: text, alias: text }).strict();
const resolution = z.discriminatedUnion('type', [
  z.object({ type: z.literal('found'), customerId: text, name: text, balancePaise: balance }).strict(),
  z.object({ type: z.literal('ambiguous'), candidates: z.array(candidate).min(1) }).strict(),
  z.object({ type: z.literal('unknown') }).strict(),
]);
export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Activate') }).strict(),
  z.object({ type: z.literal('Stop') }).strict(),
  z.object({ type: z.literal('Timeout') }).strict(),
  z.object({ type: z.literal('UserIntent'), version, intent: z.unknown() }).strict(),
  z.object({ type: z.literal('CustomerResolved'), version, name: text, result: resolution }).strict(),
  z.object({ type: z.literal('CommitSucceeded'), idempotencyKey: text, attempt, transactionId: text,
    balancePaise: balance }).strict(),
  z.object({ type: z.literal('CommitFailed'), idempotencyKey: text, attempt }).strict(),
  z.object({ type: z.literal('CommitUncertain'), idempotencyKey: text, attempt }).strict(),
  z.object({ type: z.literal('Retry'), version }).strict(),
  z.object({ type: z.literal('BalanceResult'), version, customerId: text, balancePaise: balance }).strict(),
  z.discriminatedUnion('status', [
    z.object({ type: z.literal('CommitStatus'), idempotencyKey: text, attempt, status: z.literal('committed'),
      transactionId: text, balancePaise: balance }).strict(),
    z.object({ type: z.literal('CommitStatus'), idempotencyKey: text, attempt, status: z.literal('not_found') }).strict(),
  ]),
]);
export type Event = z.infer<typeof eventSchema>;
export type MessageKey = 'ask_amount' | 'ask_customer' | 'ask_alias' | 'ask_create_customer' | 'readback' |
  'readback_after_correction' | 'cancelled' | 'committed' | 'balance' | 'repeat_request' |
  'unsupported_language' | 'commit_failed' | 'commit_uncertain_retrying' | 'session_expired' |
  'repayment_unsupported';
export const MESSAGE_KEYS = ['ask_amount', 'ask_customer', 'ask_alias', 'ask_create_customer', 'readback', 'readback_after_correction', 'cancelled', 'committed', 'balance', 'repeat_request', 'unsupported_language', 'commit_failed', 'commit_uncertain_retrying', 'session_expired', 'repayment_unsupported'] as const satisfies readonly MessageKey[];
const allMessageKeysCovered: Exclude<MessageKey, typeof MESSAGE_KEYS[number]> extends never ? true : never = true;
void allMessageKeysCovered;
export type Effect = { type: 'Speak'; key: MessageKey; params: Record<string, unknown> } |
  { type: 'ResolveCustomer'; name: string; alias?: string; candidateCustomerIds?: string[] } |
  { type: 'CommitTransaction'; workspaceId: string; customer: Customer; transactionType: 'CREDIT';
    amountPaise: number; idempotencyKey: string; attempt: number } |
  { type: 'GetBalance'; customerId: string } | { type: 'ListenAfterSpeak' };
export type Dependencies = { newKey: () => string };
type Context = { session: Session; effects: Effect[]; deps: Dependencies };

function say(c: Context, key: MessageKey, params: Record<string, unknown> = {}) {
  c.effects.push({ type: 'Speak', key, params });
  if (!['cancelled', 'committed', 'balance', 'session_expired', 'commit_failed',
    'commit_uncertain_retrying'].includes(key)) c.effects.push({ type: 'ListenAfterSpeak' });
}
function change(c: Context, state: State) {
  c.session = { ...c.session, state, version: c.session.version + 1 };
}
function resetTransient(s: Session): Session {
  return { ...s, pending: null, commitKey: null, operation: undefined, resolvingName: undefined,
    createName: undefined, correction: undefined, ambiguity: undefined, balanceCustomerId: undefined, balanceCustomerName: undefined,
    commitStatus: undefined, commitAttempt: undefined };
}
function buildCommitEffect(s: Session): Extract<Effect, { type: 'CommitTransaction' }> | null {
  const p = s.pending;
  if (!p?.customer || !p.amountPaise || !Number.isSafeInteger(p.amountPaise) ||
      p.amountPaise <= 0 || p.amountPaise > MAX_AMOUNT_PAISE || !s.commitKey) return null;
  return { type: 'CommitTransaction', workspaceId: s.workspaceId, customer: p.customer,
    transactionType: 'CREDIT', amountPaise: p.amountPaise, idempotencyKey: s.commitKey,
    attempt: (s.commitAttempt ?? 0) + 1 };
}
function commit(c: Context) {
  const effect = buildCommitEffect(c.session);
  if (!effect) return;
  c.effects.push(effect);
  c.session.commitAttempt = effect.attempt;
  c.session.commitStatus = 'inflight';
  change(c, 'Saving');
}
function advance(c: Context) {
  const s = c.session;
  if (!s.pending?.customer) {
    change(c, 'Clarification');
    say(c, 'ask_customer');
  } else if (!s.pending.amountPaise) {
    change(c, 'Clarification');
    say(c, 'ask_amount');
  } else {
    if (!s.commitKey) s.commitKey = c.deps.newKey();
    const key = s.correction ? 'readback_after_correction' : 'readback';
    s.correction = false;
    change(c, 'AwaitingConfirmation');
    say(c, key, { ...s.pending });
  }
}
function resolve(c: Context, name: string, alias?: string) {
  c.session.resolvingName = name;
  change(c, 'Processing');
  const ids = c.session.ambiguity?.candidates.map(item => item.customerId);
  c.effects.push(alias && ids ? { type: 'ResolveCustomer', name, alias, candidateCustomerIds: ids } :
    { type: 'ResolveCustomer', name });
}
function handleCustomer(c: Context, event: Extract<Event, { type: 'CustomerResolved' }>) {
  const s = c.session;
  if (s.state !== 'Processing' || event.version !== s.version || event.name !== s.resolvingName) return;
  const result = event.result;
  if (result.type === 'found' && s.ambiguity &&
      !s.ambiguity.candidates.some(item => item.customerId === result.customerId)) return;
  if (result.type === 'ambiguous') {
    s.ambiguity = { name: event.name, candidates: result.candidates };
    change(c, 'Clarification');
    say(c, 'ask_alias', { candidates: result.candidates });
  } else if (result.type === 'unknown') {
    if (s.ambiguity) {
      change(c, 'Clarification');
      say(c, 'ask_alias', { candidates: s.ambiguity.candidates });
      return;
    }
    s.createName = s.operation === 'credit' ? event.name : undefined;
    change(c, 'Clarification');
    say(c, s.operation === 'balance' ? 'ask_customer' : 'ask_create_customer', { name: event.name });
  } else if (s.operation === 'balance') {
    s.resolvingName = undefined;
    s.ambiguity = undefined;
    s.balanceCustomerId = result.customerId;
    s.balanceCustomerName = result.name;
    change(c, 'Processing');
    c.effects.push({ type: 'GetBalance', customerId: result.customerId });
  } else if (s.pending) {
    s.pending = { ...s.pending, customer: { kind: 'existing', customerId: result.customerId,
      name: result.name }, priorBalancePaise: result.balancePaise };
    s.resolvingName = undefined;
    s.ambiguity = undefined;
    advance(c);
  }
}
function handleIntent(c: Context, value: unknown) {
  const s = c.session;
  if (s.state === 'Error' && s.commitStatus === 'not_found') {
    const parsed = parseIntent(value);
    if (parsed.ok && parsed.intent.intent === 'cancel_transaction') {
      c.session = resetTransient(s);
      change(c, 'Cancelled');
      say(c, 'cancelled');
    }
    return;
  }
  if (['Idle', 'Saving', 'Completed', 'Cancelled', 'Error'].includes(s.state)) return;
  const parsed = parseIntent(value);
  if (!parsed.ok) {
    say(c, s.state === 'AwaitingConfirmation' ? 'readback' : 'repeat_request', s.pending ? { ...s.pending } : {});
    return;
  }
  const i = parsed.intent;
  if (i.language === 'other') { say(c, 'unsupported_language'); return; }
  if (i.intent === 'record_repayment') { say(c, 'repayment_unsupported'); return; }
  if (i.intent === 'cancel_transaction') {
    c.session = resetTransient(s);
    change(c, 'Cancelled');
    say(c, 'cancelled');
    return;
  }
  if (s.createName && s.operation === 'credit' && i.intent === 'confirm_transaction' && s.pending) {
    s.pending = { ...s.pending, customer: { kind: 'new', name: s.createName }, priorBalancePaise: null };
    s.createName = undefined;
    advance(c);
    return;
  }
  if (i.intent === 'confirm_transaction') {
    if (s.state === 'AwaitingConfirmation') commit(c);
    return;
  }
  if (i.intent === 'record_credit' && s.state === 'Listening') {
    s.operation = 'credit';
    s.pending = { customer: null, amountPaise: i.amount_paise, priorBalancePaise: null };
  } else if (i.intent === 'get_balance' && s.state === 'Listening') {
    s.operation = 'balance';
  } else if ((i.intent === 'provide_missing_information' || i.intent === 'correct_transaction') &&
      (s.state === 'Clarification' || s.state === 'AwaitingConfirmation')) {
    if (s.ambiguity && i.customer_name) {
      resolve(c, s.ambiguity.name, i.customer_name);
      return;
    }
    if (s.pending && (i.amount_paise !== null || i.customer_name)) {
      s.pending = { ...s.pending, amountPaise: i.amount_paise ?? s.pending.amountPaise,
        ...(i.customer_name ? { customer: null, priorBalancePaise: null } : {}) };
      s.commitKey = null;
      s.commitAttempt = undefined;
      s.correction = i.intent === 'correct_transaction';
      s.createName = undefined;
    }
  } else {
    say(c, s.state === 'AwaitingConfirmation' ? 'readback' : 'repeat_request', s.pending ? { ...s.pending } : {});
    return;
  }
  if (i.customer_name) resolve(c, i.customer_name);
  else if (s.operation === 'balance') { change(c, 'Clarification'); say(c, 'ask_customer'); }
  else advance(c);
}
function handleCommitResult(c: Context, event: Extract<Event, { idempotencyKey: string }>) {
  const s = c.session;
  if (!['Saving', 'Error'].includes(s.state) || event.idempotencyKey !== s.commitKey) return;
  if (event.attempt > (s.commitAttempt ?? 0)) return;
  if (event.type !== 'CommitSucceeded' && !(event.type === 'CommitStatus' && event.status === 'committed') &&
      event.attempt !== s.commitAttempt) return;
  if (event.type === 'CommitSucceeded' || (event.type === 'CommitStatus' && event.status === 'committed')) {
    change(c, 'Completed');
    say(c, 'committed', { transactionId: event.transactionId, balancePaise: event.balancePaise,
      customerName: s.pending?.customer?.name, amountPaise: s.pending?.amountPaise });
  } else if (event.type === 'CommitStatus' && event.status === 'not_found') {
    s.commitStatus = 'not_found';
    change(c, 'Error');
  } else if (event.type === 'CommitFailed' || event.type === 'CommitUncertain') {
    s.commitStatus = 'retryable';
    change(c, 'Error');
    say(c, event.type === 'CommitFailed' ? 'commit_failed' : 'commit_uncertain_retrying');
  }
}
export function step(session: Session, input: unknown, now: number, deps: Dependencies):
  { session: Session; effects: Effect[] } {
  let parsed;
  try { parsed = eventSchema.safeParse(input); } catch { return { session, effects: [] }; }
  if (!parsed.success) return { session, effects: [] };
  const event = parsed.data;
  const c: Context = { session: { ...session }, effects: [], deps };
  const unresolved = ['Saving', 'Error'].includes(session.state) && !!session.commitKey;
  if (now >= session.expiresAt && !unresolved && !['Completed', 'Cancelled'].includes(session.state)) {
    c.session = resetTransient(c.session);
    change(c, 'Cancelled');
    say(c, 'session_expired');
    return { session: c.session, effects: c.effects };
  }
  if (event.type === 'CustomerResolved' &&
      (event.version !== session.version || event.name !== session.resolvingName)) return { session: c.session, effects: c.effects };
  if ('version' in event && event.version !== session.version) {
    say(c, 'repeat_request');
    return { session: c.session, effects: c.effects };
  }
  if ('idempotencyKey' in event) handleCommitResult(c, event);
  else if (event.type === 'Activate' && ['Idle', 'Completed', 'Cancelled'].includes(session.state)) {
    if (now < session.expiresAt) { c.session = resetTransient(c.session); change(c, 'Listening'); }
  } else if (event.type === 'Stop' || event.type === 'Timeout') {
    if (unresolved) { if (session.state !== 'Error') change(c, 'Error'); }
    else if (session.state !== 'Completed') {
      c.session = resetTransient(c.session);
      change(c, 'Cancelled');
      say(c, 'cancelled');
    }
  } else if (event.type === 'Retry' && session.state === 'Error' && session.commitKey &&
      (session.commitStatus === 'retryable' || session.commitStatus === 'not_found')) commit(c);
  else if (event.type === 'CustomerResolved') handleCustomer(c, event);
  else if (event.type === 'UserIntent') handleIntent(c, event.intent);
  else if (event.type === 'BalanceResult' && session.state === 'Processing' &&
      session.operation === 'balance' && event.customerId === session.balanceCustomerId) {
    change(c, 'Completed');
    say(c, 'balance', { balancePaise: event.balancePaise, customerName: session.balanceCustomerName });
  }
  return { session: c.session, effects: c.effects };
}
