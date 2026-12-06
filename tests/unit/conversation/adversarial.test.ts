import { expect, it } from 'vitest';
import { step, type Session, type Event } from '@/modules/conversation';

const draft = (state: Session['state'] = 'AwaitingConfirmation'): Session => ({
  id: 's', workspaceId: 'w', state, version: 3, language: 'hi-IN', expiresAt: 100,
  pending: { customer: { kind: 'existing', customerId: 'a', name: 'A' }, amountPaise: 45000, priorBalancePaise: 0 },
  commitKey: 'k', commitAttempt: 1, operation: 'credit', commitStatus: state === 'Error' ? 'retryable' : undefined,
});
const deps = { newKey: () => 'new' };
const send = (s: Session, e: unknown, now = 1) => step(s, e as Event, now, deps);
const confirm = { type: 'UserIntent', version: 3, intent: { intent: 'confirm_transaction', customer_name: null,
  amount_paise: null, language: 'hi-IN', missing_fields: [] } };
const has = (effects: ReturnType<typeof step>['effects'], type: string) => effects.some(e => e.type === type);

it('rejects unversioned sensitive events at runtime', () => {
  const { version: _v, ...unversioned } = confirm;
  void _v;
  expect(has(send(draft(), unversioned).effects, 'CommitTransaction')).toBe(false);
  expect(send(draft('Error'), { type: 'Retry' }).effects).toEqual([]);
  expect(send(draft('Saving'), { type: 'CommitSucceeded', transactionId: 't', balancePaise: 1 }).effects).toEqual([]);
});
it.each(['Stop', 'Timeout'])('preserves an uncertain write on %s', type => {
  const s = draft('Error');
  const result = send(s, { type });
  expect(result.session.commitKey).toBe('k');
  expect(result.session.pending).toEqual(s.pending);
  expect(result.session.state).toBe('Error');
});
it('preserves an uncertain write on expiry', () => {
  expect(send(draft('Error'), { type: 'Activate' }, 100).session.commitKey).toBe('k');
});
it('does not announce a different customer balance', () => {
  const s = { ...draft('Processing'), operation: 'balance' as const, balanceCustomerId: 'a' };
  expect(send(s, { type: 'BalanceResult', version: 3, customerId: 'b', balancePaise: 123 }).effects).toEqual([]);
});
it('limits alias resolution to the original candidates', () => {
  const s = { ...draft('Clarification'), ambiguity: { name: 'A', candidates: [
    { customerId: 'a', alias: 'shop' }, { customerId: 'b', alias: 'home' },
  ] } };
  const e = { ...confirm, intent: { ...confirm.intent, intent: 'provide_missing_information', customer_name: 'shop' } };
  expect(send(s, e).effects).toContainEqual({ type: 'ResolveCustomer', name: 'A', alias: 'shop', candidateCustomerIds: ['a', 'b'] });
});
it('cleans up an expired draft even for a stale event', () => {
  const result = send(draft(), { ...confirm, version: 1 }, 100);
  expect(result.session.pending).toBeNull();
  expect(result.session.commitKey).toBeNull();
});
it.each(['Processing', 'Clarification', 'Listening', 'Idle', 'Saving', 'Completed', 'Cancelled'] as const)(
  'never commits confirmation in %s', state => {
    expect(has(send(draft(state), confirm).effects, 'CommitTransaction')).toBe(false);
  },
);
it('accepts late success by key exactly once after retry', () => {
  const s = send(draft('Error'), { type: 'Retry', version: 3 }).session;
  const success = { type: 'CommitSucceeded', idempotencyKey: 'k', attempt: 1, transactionId: 't', balancePaise: 125000 };
  const result = send(s, success);
  expect(result.session.state).toBe('Completed');
  expect(result.effects).toContainEqual(expect.objectContaining({ type: 'Speak', key: 'committed' }));
  expect(send(result.session, success).effects).toEqual([]);
});

it('rejects an alias resolution outside the original candidates', () => {
  const s = { ...draft('Processing'), resolvingName: 'A', ambiguity: { name: 'A', candidates: [
    { customerId: 'a', alias: 'shop' }, { customerId: 'b', alias: 'home' },
  ] } };
  const result = send(s, { type: 'CustomerResolved', version: 3, name: 'A',
    result: { type: 'found', customerId: 'c', name: 'C', balancePaise: 0 } });
  expect(result.session).toEqual(s);
  expect(result.effects).toEqual([]);
});
it('does not retry a still in-flight write after stop', () => {
  const stopped = send(draft('Saving'), { type: 'Stop' }).session;
  expect(has(send(stopped, { type: 'Retry', version: stopped.version }).effects, 'CommitTransaction')).toBe(false);
});
it('resets completed and cancelled sessions when reactivated', () => {
  for (const state of ['Completed', 'Cancelled'] as const) {
    const result = send(draft(state), { type: 'Activate' });
    expect(result.session).toMatchObject({ state: 'Listening', pending: null, commitKey: null, version: 4 });
  }
});
it('rejects extra event fields and missing intent', () => {
  expect(send(draft(), { ...confirm, extra: true }).effects).toEqual([]);
  expect(send(draft(), { type: 'UserIntent', version: 3 }).effects).toEqual([]);
});
it('changes key after an amount correction', () => {
  const result = send(draft(), { ...confirm, intent: { ...confirm.intent,
    intent: 'correct_transaction', amount_paise: 35000 } });
  expect(result.session.commitKey).toBe('new');
});

it('correlates failed attempts while accepting a late successful attempt exactly once', () => {
  const first = send({ ...draft(), commitAttempt: undefined }, confirm);
  expect(first.effects).toContainEqual(expect.objectContaining({ type: 'CommitTransaction', attempt: 1 }));
  const key = first.session.commitKey!;
  const failed = send(first.session, { type: 'CommitUncertain', idempotencyKey: key, attempt: 1 });
  expect(failed.session.state).toBe('Error');
  const retry = send(failed.session, { type: 'Retry', version: failed.session.version });
  expect(retry.effects).toContainEqual(expect.objectContaining({ type: 'CommitTransaction', attempt: 2 }));
  for (const type of ['CommitFailed', 'CommitUncertain']) {
    const stale = send(retry.session, { type, idempotencyKey: key, attempt: 1 });
    expect(stale.session).toEqual(retry.session);
    expect(stale.effects).toEqual([]);
  }
  const current = send(retry.session, { type: 'CommitFailed', idempotencyKey: key, attempt: 2 });
  expect(current.session.state).toBe('Error');
  const success = { type: 'CommitSucceeded', idempotencyKey: key, attempt: 1,
    transactionId: 't', balancePaise: 125000 };
  const completed = send(retry.session, success);
  expect(completed.session.state).toBe('Completed');
  expect(completed.effects).toContainEqual(expect.objectContaining({ type: 'Speak', key: 'committed' }));
  expect(send(completed.session, success).effects).toEqual([]);
});
it('ignores stale not-found status during a newer attempt', () => {
  const s = { ...draft('Saving'), commitAttempt: 2, commitStatus: 'inflight' as const };
  const result = send(s, { type: 'CommitStatus', idempotencyKey: 'k', attempt: 1, status: 'not_found' });
  expect(result.session).toEqual(s);
  expect(result.effects).toEqual([]);
});
it('accepts a committed status from an earlier attempt once', () => {
  const s = { ...draft('Saving'), commitAttempt: 2, commitStatus: 'inflight' as const };
  const event = { type: 'CommitStatus', idempotencyKey: 'k', attempt: 1, status: 'committed',
    transactionId: 't', balancePaise: 125000 };
  const result = send(s, event);
  expect(result.session.state).toBe('Completed');
  expect(send(result.session, event).effects).toEqual([]);
});
