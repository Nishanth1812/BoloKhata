import { describe, expect, it } from 'vitest';
import { formatMessage, formatSpokenAmount } from '../../../src/modules/messages';

describe('spoken messages', () => {
  it('formats Indian currency and rejects invalid amounts', () => {
    expect(formatSpokenAmount(125000, 'en-IN')).toBe('1,250 rupees');
    expect(formatSpokenAmount(80050, 'hi-IN')).toBe('800 रुपये 50 पैसे');
    expect(() => formatSpokenAmount(-1, 'en-IN')).toThrow();
  });
  it('reads back and confirms the correct amount', () => {
    expect(formatMessage('readback', { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 45000, priorBalancePaise: 80000 }, 'hi-IN')).toBe('Ramesh का पहले से 800 रुपये उधार है। क्या मैं 450 रुपये और जोड़ दूं?');
    expect(formatMessage('committed', { customerName: 'Ramesh', amountPaise: 45000, balancePaise: 125000 }, 'en-IN')).toBe('Added 450 rupees. Ramesh now owes a total of 1,250 rupees.');
  });
});

describe('message coverage', () => {
  const keys = ['ask_amount', 'ask_customer', 'ask_alias', 'ask_create_customer', 'readback', 'readback_after_correction', 'cancelled', 'committed', 'balance', 'repeat_request', 'unsupported_language', 'commit_failed', 'commit_uncertain_retrying', 'session_expired', 'repayment_unsupported'] as const;
  const params = { customer: { kind: 'existing', name: 'Ramesh' }, customerName: 'Ramesh', name: 'Ramesh', amountPaise: 45000, balancePaise: 125000, priorBalancePaise: 80000, candidates: [{ alias: 'one' }, { alias: 'two' }] };
  for (const language of ['hi-IN', 'te-IN', 'en-IN'] as const) {
    for (const key of keys) it(`${language} ${key}`, () => {
      const result = formatMessage(key, params, language);
      expect(result.length).toBeGreaterThan(0);
      expect(result).not.toMatch(/[{}]|undefined|null|NaN/);
    });
    it(`${language} sanitizes names`, () => {
      const result = formatMessage('balance', { customerName: '\n<>' + 'a'.repeat(500), balancePaise: 0 }, language);
      expect(result).not.toMatch(/[<>\n]/);
      expect(result).not.toContain('a'.repeat(61));
    });
  }
  it.each([[0, '0 rupees'], [50, '0 rupees 50 paise'], [99, '0 rupees 99 paise'], [100, '1 rupees'], [80050, '800 rupees 50 paise'], [125000, '1,250 rupees'], [123456700, '12,34,567 rupees']] as const)('formats %i paise', (amount, expected) => {
    expect(formatSpokenAmount(amount, 'en-IN')).toBe(expected);
  });
  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects %s', amount => {
    expect(() => formatSpokenAmount(amount, 'en-IN')).toThrow();
  });
});

it('formats spoken effects from confirmed and corrected transactions', async () => {
  const { step } = await import('../../../src/modules/conversation');
  for (const corrected of [false, true]) {
    let session: import('../../../src/modules/conversation').Session = { id: 's', workspaceId: 'w', state: 'Listening', language: 'en-IN', version: 0, pending: null, commitKey: null, expiresAt: 1000 };
    const speak: string[] = [];
    const send = (event: unknown) => { const result = step(session, event, 1, { newKey: () => 'key' }); session = result.session; for (const effect of result.effects) if (effect.type === 'Speak') speak.push(formatMessage(effect.key, effect.params, 'en-IN')); };
    const intent = (kind: string, customer: string | null, amount: number | null) => ({ intent: kind, customer_name: customer, amount_paise: amount, language: 'en-IN', missing_fields: [] });
    send({ type: 'UserIntent', version: session.version, intent: intent('record_credit', 'Ramesh', 45000) });
    send({ type: 'CustomerResolved', version: session.version, name: 'Ramesh', result: { type: 'found', customerId: 'r', name: 'Ramesh', balancePaise: 80000 } });
    if (corrected) send({ type: 'UserIntent', version: session.version, intent: intent('correct_transaction', null, 35000) });
    send({ type: 'UserIntent', version: session.version, intent: intent('confirm_transaction', null, null) });
    send({ type: 'CommitSucceeded', idempotencyKey: 'key', attempt: 1, transactionId: 't', balancePaise: corrected ? 115000 : 125000 });
    expect(speak.at(-1)).toBe(corrected ? 'Added 350 rupees. Ramesh now owes a total of 1,150 rupees.' : 'Added 450 rupees. Ramesh now owes a total of 1,250 rupees.');
  }
});
