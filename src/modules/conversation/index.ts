import { parseIntent, type Intent } from '@/modules/intelligence/intents';
import { MAX_AMOUNT_PAISE } from '@/modules/ledger/money';

export type State = 'Idle' | 'Listening' | 'Processing' | 'Clarification' | 'AwaitingConfirmation' | 'Saving' | 'Completed' | 'Cancelled' | 'Error';
export type Customer = { kind: 'existing'; customerId: string; name: string } | { kind: 'new'; name: string };
export type PendingTransaction = { customer: Customer | null; amountPaise: number | null; priorBalancePaise: number | null };
export type Session = { id: string; workspaceId: string; state: State; language: Intent['language']; version: number; pending: PendingTransaction | null; commitKey: string | null; expiresAt: number; operation?: 'credit' | 'balance'; resolvingName?: string; createName?: string; correction?: boolean };
export type Event = { type: 'Activate' | 'Timeout' | 'Stop' } | { type: 'UserIntent'; version: number; intent: unknown } | { type: 'CustomerResolved'; version: number; name: string; result: { type: 'found'; customerId: string; name: string; balancePaise: number } | { type: 'ambiguous'; candidates: { customerId: string; alias: string }[] } | { type: 'unknown' } } | { type: 'CommitSucceeded'; version: number; transactionId: string; balancePaise: number } | { type: 'CommitFailed' | 'CommitUncertain'; version: number } | { type: 'BalanceResult'; balancePaise: number } | { type: 'Retry'; version: number };
export type MessageKey = 'ask_amount' | 'ask_customer' | 'ask_alias' | 'ask_create_customer' | 'readback' | 'readback_after_correction' | 'cancelled' | 'committed' | 'balance' | 'repeat_request' | 'unsupported_language' | 'commit_failed' | 'commit_uncertain_retrying' | 'session_expired' | 'repayment_unsupported';
export type Effect = { type: 'Speak'; key: MessageKey; params: Record<string, unknown> } | { type: 'ResolveCustomer'; name: string } | { type: 'CommitTransaction'; workspaceId: string; customer: Customer; transactionType: 'CREDIT'; amountPaise: number; idempotencyKey: string } | { type: 'GetBalance'; customerId: string } | { type: 'ListenAfterSpeak' };
export type Dependencies = { newKey: () => string };
export function step(session: Session, event: Event, now: number, deps: Dependencies): { session: Session; effects: Effect[] } {
  let s = { ...session }; const effects: Effect[] = [];
  const say = (key: MessageKey, params: Record<string, unknown> = {}) => { effects.push({ type: 'Speak', key, params }); if (!['cancelled', 'committed', 'balance', 'session_expired', 'commit_failed', 'commit_uncertain_retrying'].includes(key)) effects.push({ type: 'ListenAfterSpeak' }); };
  const done = () => ({ session: s, effects });
  const change = (state: State) => { s = { ...s, state, version: s.version + 1 }; };
  const commit = () => { const p = s.pending; if (!p?.customer || !p.amountPaise || !Number.isSafeInteger(p.amountPaise) || p.amountPaise > MAX_AMOUNT_PAISE || p.amountPaise <= 0 || !s.commitKey) return; effects.push({ type: 'CommitTransaction', workspaceId: s.workspaceId, customer: p.customer, amountPaise: p.amountPaise, idempotencyKey: s.commitKey, transactionType: 'CREDIT' }); change('Saving'); };
  const advance = () => { if (!s.pending?.customer) { change('Clarification'); say('ask_customer'); } else if (!s.pending.amountPaise) { change('Clarification'); say('ask_amount'); } else { if (!s.commitKey) s.commitKey = deps.newKey(); change('AwaitingConfirmation'); say(s.correction ? 'readback_after_correction' : 'readback', { ...s.pending }); s.correction = false; } };
  if (event.type === 'CustomerResolved' && (event.version !== s.version || event.name !== s.resolvingName)) return done();
  if ('version' in event && event.version !== s.version) { say(s.state === 'Cancelled' || now >= s.expiresAt ? 'session_expired' : 'repeat_request'); return done(); }
  if (now >= s.expiresAt && s.state !== 'Saving' && s.state !== 'Completed') { if (s.state !== 'Cancelled') { s.pending = null; s.commitKey = null; change('Cancelled'); } say('session_expired'); return done(); }
  if (event.type === 'Timeout' || event.type === 'Stop') { if (s.state !== 'Saving' && s.state !== 'Completed') { s.pending = null; s.commitKey = null; change('Cancelled'); say('cancelled'); } return done(); }
  if (event.type === 'Activate' && s.state === 'Idle') { change('Listening'); return done(); }
  if (event.type === 'CommitSucceeded' && s.state === 'Saving') { change('Completed'); say('committed', { transactionId: event.transactionId, balancePaise: event.balancePaise }); return done(); }
  if ((event.type === 'CommitFailed' || event.type === 'CommitUncertain') && s.state === 'Saving') { change('Error'); say(event.type === 'CommitFailed' ? 'commit_failed' : 'commit_uncertain_retrying'); return done(); }
  if (event.type === 'Retry' && s.state === 'Error') { commit(); return done(); }
  if (event.type === 'BalanceResult' && s.state === 'Processing' && s.operation === 'balance') { change('Completed'); say('balance', { balancePaise: event.balancePaise }); return done(); }
  if (event.type === 'CustomerResolved' && s.state === 'Processing' && s.resolvingName) { const r = event.result; if (r.type === 'ambiguous') { change('Clarification'); say('ask_alias', { candidates: r.candidates }); } else if (r.type === 'unknown') { s.createName = s.resolvingName; change('Clarification'); say(s.operation === 'balance' ? 'ask_customer' : 'ask_create_customer', { name: s.createName }); } else if (s.operation === 'balance') { s.resolvingName = undefined; change('Processing'); effects.push({ type: 'GetBalance', customerId: r.customerId }); } else if (s.pending) { s.pending = { ...s.pending, customer: { kind: 'existing', customerId: r.customerId, name: r.name }, priorBalancePaise: r.balancePaise }; s.resolvingName = undefined; advance(); } return done(); }
  if (event.type === 'UserIntent' && s.state === 'Cancelled') { say('session_expired'); return done(); }
  if (event.type !== 'UserIntent' || ['Idle', 'Saving', 'Completed', 'Cancelled', 'Error'].includes(s.state)) return done();
  const parsed = parseIntent(event.intent);
  if (!parsed.ok) { say(s.state === 'AwaitingConfirmation' ? 'readback' : 'repeat_request', s.pending ? { ...s.pending } : {}); return done(); }
  const i = parsed.intent;
  if (i.language === 'other') { say('unsupported_language'); return done(); }
  if (i.intent === 'record_repayment') { say('repayment_unsupported'); return done(); }
  if (i.intent === 'cancel_transaction') { s.pending = null; s.commitKey = null; change('Cancelled'); say('cancelled'); return done(); }
  if (s.createName && s.operation === 'credit' && i.intent === 'confirm_transaction' && s.pending) { s.pending = { ...s.pending, customer: { kind: 'new', name: s.createName }, priorBalancePaise: null }; s.createName = undefined; advance(); return done(); }
  if (i.intent === 'confirm_transaction') { if (s.state === 'AwaitingConfirmation') commit(); return done(); }
  if (i.intent === 'record_credit' && s.state === 'Listening') { s.operation = 'credit'; s.pending = { customer: null, amountPaise: i.amount_paise, priorBalancePaise: null }; s.commitKey = null; }
  else if (i.intent === 'get_balance' && s.state === 'Listening') { s.operation = 'balance'; }
  else if ((i.intent === 'provide_missing_information' || i.intent === 'correct_transaction') && (s.state === 'Clarification' || s.state === 'AwaitingConfirmation')) { if (s.pending && (i.amount_paise !== null || i.customer_name)) { s.pending = { ...s.pending, amountPaise: i.amount_paise ?? s.pending.amountPaise, ...(i.customer_name ? { customer: null, priorBalancePaise: null } : {}) }; s.commitKey = null; s.correction = i.intent === 'correct_transaction'; s.createName = undefined; } }
  else { say(s.state === 'AwaitingConfirmation' ? 'readback' : 'repeat_request', s.pending ? { ...s.pending } : {}); return done(); }
  if (i.customer_name) { s.resolvingName = i.customer_name; change('Processing'); effects.push({ type: 'ResolveCustomer', name: i.customer_name }); } else if (s.operation === 'balance') { change('Clarification'); say('ask_customer'); } else advance();
  return done();
}
