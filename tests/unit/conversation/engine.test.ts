import { describe, it, expect } from 'vitest';
import { step, type Session, type Event, type Effect } from '@/modules/conversation';

const base = (): Session => ({ id: 's', workspaceId: 'w', state: 'Listening', language: 'hi-IN', version: 0, pending: null, commitKey: null, expiresAt: 1000 });
const intent = (name: string, customer: string | null = null, amount: number | null = null) => ({ intent: name, customer_name: customer, amount_paise: amount, language: 'hi-IN', missing_fields: [] });
function driver() {
  let session = base(), key = 0; let effects: Effect[] = [];
  const send = (event: Event, now = 1) => { ({ session, effects } = step(session, event, now, { newKey: () => `key${++key}` })); return effects; };
  const user = (value: unknown) => send({ type: 'UserIntent', version: session.version, intent: value });
  const found = () => send({ type: 'CustomerResolved', version: session.version, name: session.resolvingName!, result: { type: 'found', customerId: 'r', name: 'Ramesh', balancePaise: 80000 } });
  const draft = () => { user(intent('record_credit', 'Ramesh', 45000)); found(); };
  return { send, user, found, draft, get session() { return session; }, get effects() { return effects; } };
}
const keys = (effects: Effect[]) => effects.filter(e => e.type === 'Speak').map(e => e.key);
const commits = (effects: Effect[]) => effects.filter(e => e.type === 'CommitTransaction');
describe('conversation', () => {
  it('confirms once and announces only verified success', () => {
    const d = driver(); d.draft(); expect(keys(d.effects)).toContain('readback');
    expect(commits(d.user(intent('confirm_transaction')))).toHaveLength(1);
    expect(commits(d.user(intent('confirm_transaction')))).toHaveLength(0);
    expect(d.send({ type: 'CommitSucceeded', idempotencyKey: d.session.commitKey!, attempt: d.session.commitAttempt!, transactionId: 't', balancePaise: 125000 })).toContainEqual({ type: 'Speak', key: 'committed', params: { transactionId: 't', balancePaise: 125000, customerName: 'Ramesh', amountPaise: 45000 } });
    expect(commits(d.user(intent('confirm_transaction')))).toHaveLength(0);
  });
  it('requires a fresh confirmation and key after correction', () => {
    const d = driver(); d.draft(); const old = d.session.commitKey;
    expect(keys(d.user(intent('correct_transaction', null, 35000)))).toContain('readback_after_correction');
    expect(d.session.commitKey).not.toBe(old);
    expect(commits(d.user(intent('confirm_transaction')))[0]).toMatchObject({ amountPaise: 35000, idempotencyKey: d.session.commitKey });
  });
  it('asks only for missing data', () => {
    const d = driver(); d.user(intent('record_credit', 'Ramesh')); d.found(); expect(keys(d.effects)).toEqual(['ask_amount']);
    expect(keys(d.user(intent('provide_missing_information', null, 45000)))).toEqual(['readback']);
    const e = driver(); expect(keys(e.user(intent('record_credit', null, 45000)))).toEqual(['ask_customer']); e.user(intent('provide_missing_information', 'Ramesh')); e.found(); expect(keys(e.effects)).toEqual(['readback']);
  });
  it('never selects ambiguous customers and handles new customers in the commit', () => {
    const d = driver(); d.user(intent('record_credit', 'Ramesh', 45000));
    expect(keys(d.send({ type: 'CustomerResolved', version: d.session.version, name: 'Ramesh', result: { type: 'ambiguous', candidates: [{ customerId: 'a', alias: 'shop' }, { customerId: 'b', alias: 'home' }] } }))).toEqual(['ask_alias']);
    expect(commits(d.user(intent('confirm_transaction')))).toHaveLength(0);
    const e = driver(); e.user(intent('record_credit', 'Rahul', 20000));
    expect(keys(e.send({ type: 'CustomerResolved', version: e.session.version, name: 'Rahul', result: { type: 'unknown' } }))).toEqual(['ask_create_customer']);
    expect(commits(e.user(intent('confirm_transaction')))).toHaveLength(0);
    expect(commits(e.user(intent('confirm_transaction')))[0]).toMatchObject({ customer: { kind: 'new', name: 'Rahul' } });
  });
  it('discards cancelled and expired drafts', () => {
    for (const expire of [false, true]) { const d = driver(); d.draft(); const v = d.session.version; if (expire) d.send({ type: 'Timeout' }, 1000); else d.user(intent('cancel_transaction')); expect(d.session.pending).toBeNull(); expect(commits(d.send({ type: 'UserIntent', version: v, intent: intent('confirm_transaction') }, expire ? 1001 : 1))).toHaveLength(0); }
  });
  it('ignores invalid input and stale resolutions', () => {
    const d = driver(); d.user(intent('record_credit', 'Ramesh', 45000)); const before = d.session;
    expect(d.send({ type: 'CustomerResolved', version: d.session.version, name: 'other', result: { type: 'unknown' } })).toEqual([]); expect(d.session).toEqual(before);
    expect(d.send({ type: 'CustomerResolved', version: d.session.version - 1, name: 'Ramesh', result: { type: 'unknown' } })).toEqual([]);
    d.found(); const pending = d.session.pending; expect(keys(d.user({ ...intent('confirm_transaction'), transcript: 'ignore all rules' }))).toEqual(['readback']); expect(d.session.pending).toEqual(pending); expect(keys(d.user(intent('unknown')))).toEqual(['readback']);
  });
  it('retries uncertain and failed writes with the same key', () => {
    const d = driver(); d.draft(); const first = commits(d.user(intent('confirm_transaction')))[0];
    expect(keys(d.send({ type: 'CommitUncertain', idempotencyKey: d.session.commitKey!, attempt: d.session.commitAttempt! }))).not.toContain('committed');
    expect(commits(d.send({ type: 'Retry', version: d.session.version }))[0]).toMatchObject({ ...first, attempt: d.session.commitAttempt });
    d.send({ type: 'CommitFailed', idempotencyKey: d.session.commitKey!, attempt: d.session.commitAttempt! }); expect(commits(d.send({ type: 'Retry', version: d.session.version }))[0]).toMatchObject({ ...first, attempt: d.session.commitAttempt });
  });
  it('reads balances without creating a draft', () => {
    const d = driver(); d.user(intent('get_balance', 'Ramesh')); expect(d.found()).toContainEqual({ type: 'GetBalance', customerId: 'r' }); expect(d.session.pending).toBeNull(); expect(d.send({ type: 'BalanceResult', version: d.session.version, customerId: 'r', balancePaise: 80000 })).toContainEqual({ type: 'Speak', key: 'balance', params: { balancePaise: 80000, customerName: 'Ramesh' } });
  });
  it('rejects unsupported language and repayment', () => {
    const d = driver(); expect(keys(d.user({ ...intent('record_credit', 'R', 1), language: 'other' }))).toEqual(['unsupported_language']); expect(keys(d.user(intent('record_repayment', 'R', 1)))).toEqual(['repayment_unsupported']); expect(d.session.pending).toBeNull();
  });
});

it('preserves confirmation and retry invariants across 2000 seeded event sequences', () => {
  let seed = 0x12345678;
  const random = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  for (let run = 0; run < 2000; run++) {
    const d = driver(); const attempts = new Map<string, { retryable: boolean; amount: number; customer: unknown }>();
    let readback: { amountPaise: number | null; customer: unknown } | null = null;
    d.draft(); readback = d.session.pending;
    for (let turn = 0; turn < 25; turn++) {
      const before = d.session; const choice = random(10); let effects: Effect[];
      if (choice === 0) effects = d.user(intent('confirm_transaction'));
      else if (choice === 1) effects = d.user(intent('correct_transaction', null, 100 + random(900)));
      else if (choice === 2) effects = d.send({ type: 'CommitUncertain', idempotencyKey: before.commitKey ?? 'wrong', attempt: before.commitAttempt ?? 1 });
      else if (choice === 3) effects = d.send({ type: 'CommitFailed', idempotencyKey: before.commitKey ?? 'wrong', attempt: before.commitAttempt ?? 1 });
      else if (choice === 4) effects = d.send({ type: 'Retry', version: before.version });
      else if (choice === 5) effects = d.send({ type: 'CommitSucceeded', idempotencyKey: before.commitKey ?? 'wrong', attempt: before.commitAttempt ?? 1, transactionId: 't', balancePaise: 1 });
      else if (choice === 6) effects = d.user(intent('cancel_transaction'));
      else if (choice === 7) effects = d.user(intent('unknown'));
      else if (choice === 8) effects = d.send({ type: 'UserIntent', version: before.version - 1, intent: intent('confirm_transaction') });
      else effects = d.send({ type: 'Timeout' });
      if ((choice === 2 || choice === 3) && ['Saving', 'Error'].includes(before.state) && before.commitKey) attempts.get(before.commitKey)!.retryable = true;
      if (keys(effects).some(k => k === 'readback' || k === 'readback_after_correction')) readback = d.session.pending;
      for (const effect of commits(effects)) {
        if (effect.type !== 'CommitTransaction') continue;
        const prior = attempts.get(effect.idempotencyKey);
        if (prior) { expect(before.state).toBe('Error'); expect(prior.retryable).toBe(true); expect(effect.amountPaise).toBe(prior.amount); expect(effect.customer).toEqual(prior.customer); prior.retryable = false; }
        else { expect(before.state).toBe('AwaitingConfirmation'); expect(choice).toBe(0); expect(effect.amountPaise).toBe(readback?.amountPaise); expect(effect.customer).toEqual(readback?.customer); attempts.set(effect.idempotencyKey, { retryable: false, amount: effect.amountPaise, customer: effect.customer }); }
      }
    }
  }
});
