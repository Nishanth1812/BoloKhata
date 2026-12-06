import { expect, it } from 'vitest';
import { step, type Session, type Effect } from '@/modules/conversation';

it('maintains write and readback invariants across varied seeded sessions', () => {
  let seed = 0x8475abcd;
  const rand = (n: number) => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % n; };
  for (let run = 0; run < 2000; run++) {
    let nextKey = 0;
    let now = 0;
    let s: Session = { id: 's', workspaceId: 'w', state: 'Listening', language: 'hi-IN', version: 0,
      pending: null, commitKey: null, expiresAt: 200 };
    let readback: Session['pending'] = null;
    const attempts = new Map<string, { canRetry: boolean; amount: number; customer: unknown; attempt: number }>();
    for (let turn = 0; turn < 45; turn++) {
      const before = s;
      const customer = ['A', 'B', 'shop'][rand(3)];
      const i = (intent: string, name: string | null = null, amount: number | null = null) => ({
        type: 'UserIntent', version: s.version, intent: { intent, customer_name: name, amount_paise: amount,
          language: 'hi-IN', missing_fields: [] },
      });
      const choice = rand(27);
      const events: unknown[] = [i('record_credit', customer, 45000), i('record_credit', null, null),
        i('get_balance', customer), i('provide_missing_information', customer, null),
        i('provide_missing_information', null, 35000), i('correct_transaction', customer, 25000),
        i('confirm_transaction'), i('cancel_transaction'), i('unknown'),
        { type: 'CustomerResolved', version: s.version, name: s.resolvingName ?? 'A',
          result: { type: 'found', customerId: 'a', name: 'A', balancePaise: 80000 } },
        { type: 'CustomerResolved', version: s.version, name: s.resolvingName ?? 'A',
          result: { type: 'ambiguous', candidates: [{ customerId: 'a', alias: 'shop' }] } },
        { type: 'CustomerResolved', version: s.version, name: s.resolvingName ?? 'A', result: { type: 'unknown' } },
        { type: 'CommitUncertain', idempotencyKey: s.commitKey ?? 'wrong', attempt: s.commitAttempt ?? 1 },
        { type: 'CommitFailed', idempotencyKey: s.commitKey ?? 'wrong', attempt: s.commitAttempt ?? 1 },
        { type: 'CommitSucceeded', idempotencyKey: s.commitKey ?? 'wrong', attempt: s.commitAttempt ?? 1, transactionId: 't', balancePaise: 1 },
        { type: 'CommitStatus', idempotencyKey: s.commitKey ?? 'wrong', attempt: s.commitAttempt ?? 1, status: 'not_found' },
        { type: 'CommitStatus', idempotencyKey: 'wrong', attempt: 1, status: 'committed', transactionId: 't', balancePaise: 1 },
        { type: 'Retry', version: s.version }, { type: 'Stop' }, { type: 'Timeout' }, { type: 'Activate' },
        { type: 'BalanceResult', version: s.version, customerId: 'wrong', balancePaise: 1 },
        { ...i('confirm_transaction'), version: s.version + 1 }, { type: 'Retry', version: 'bad', extra: true },
        { type: 'CommitFailed', idempotencyKey: s.commitKey ?? 'wrong', attempt: Math.max(1, (s.commitAttempt ?? 1) - 1) },
        { type: 'CommitUncertain', idempotencyKey: s.commitKey ?? 'wrong', attempt: Math.max(1, (s.commitAttempt ?? 1) - 1) },
        { type: 'CommitStatus', idempotencyKey: s.commitKey ?? 'wrong', attempt: Math.max(1, (s.commitAttempt ?? 1) - 1), status: 'not_found' }];
      const event = events[choice] as Record<string, unknown>;
      if (rand(40) === 0) now = 200;
      const out = step(s, event, now, { newKey: () => `key${++nextKey}` });
      s = out.session;
      const speak = out.effects.filter((e): e is Extract<Effect, { type: 'Speak' }> => e.type === 'Speak');
      if (speak.some(e => e.key === 'readback' || e.key === 'readback_after_correction')) readback = s.pending;
      if (['CommitFailed', 'CommitUncertain', 'CommitStatus'].includes(event.type as string) &&
          event.idempotencyKey === before.commitKey && ['Saving', 'Error'].includes(before.state) &&
          (event.type !== 'CommitStatus' || event.status === 'not_found') &&
          event.attempt === before.commitAttempt && before.commitKey) {
        const entry = attempts.get(before.commitKey);
        if (entry) entry.canRetry = true;
      }
      for (const effect of out.effects) {
        if (effect.type !== 'CommitTransaction') continue;
        const prior = attempts.get(effect.idempotencyKey);
        if (prior) {
          expect(event.type).toBe('Retry');
          expect(before.state).toBe('Error');
          expect(prior.canRetry).toBe(true);
          expect(effect.attempt).toBe(prior.attempt + 1);
          prior.attempt = effect.attempt;
          expect(effect.amountPaise).toBe(prior.amount);
          expect(effect.customer).toEqual(prior.customer);
          prior.canRetry = false;
        } else {
          expect(event.type).toBe('UserIntent');
          expect((event.intent as { intent: string }).intent).toBe('confirm_transaction');
          expect(before.state).toBe('AwaitingConfirmation');
          expect(effect.amountPaise).toBe(readback?.amountPaise);
          expect(effect.customer).toEqual(readback?.customer);
          expect(effect.attempt).toBe(1);
          attempts.set(effect.idempotencyKey, { canRetry: false, amount: effect.amountPaise,
            customer: effect.customer, attempt: effect.attempt });
        }
      }
      if (['Saving', 'Error'].includes(before.state) && before.commitKey && s.state !== 'Completed' &&
          !(before.commitStatus === 'not_found' && event.type === 'UserIntent' &&
            (event.intent as { intent: string }).intent === 'cancel_transaction')) {
        expect(s.commitKey).toBe(before.commitKey);
      }
      if (speak.some(e => e.key === 'committed')) {
        expect(['CommitSucceeded', 'CommitStatus']).toContain(event.type);
        expect(event.idempotencyKey).toBe(before.commitKey);
      }
    }
  }
});
