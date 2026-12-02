import { MESSAGE_KEYS } from '../../../src/modules/conversation';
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
  const keys = MESSAGE_KEYS;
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
    if (corrected) expect(speak.filter(line => line.startsWith('Added'))).not.toContain('Added 450 rupees. Ramesh now owes a total of 1,250 rupees.');
    expect(speak.at(-1)).toBe(corrected ? 'Added 350 rupees. Ramesh now owes a total of 1,150 rupees.' : 'Added 450 rupees. Ramesh now owes a total of 1,250 rupees.');
  }
});

describe('exact dialogues', () => {
  const draft = (amountPaise: number, priorBalancePaise: number | null = null, kind = 'existing') => ({ customer: { kind, name: 'Ramesh' }, amountPaise, priorBalancePaise });
  const scenarios = [
    ['hi-IN', 'Ramesh का पहले से 800 रुपये उधार है। क्या मैं 450 रुपये और जोड़ दूं?', 'Ramesh के नाम पर 450 रुपये जोड़ दूं?', 'ठीक है। Ramesh के नाम पर 350 रुपये जोड़ दूं?', '450 रुपये जोड़ दिए हैं। Ramesh का कुल उधार अब 1,250 रुपये है।', '350 रुपये जोड़ दिए हैं। Ramesh का कुल उधार अब 1,150 रुपये है।', 'यह नए ग्राहक हैं। Ramesh के नाम पर 450 रुपये जोड़ दूं?', 'ये नाम मिले: Anita, घर। इनमें से कौन हैं?'],
    ['en-IN', 'Ramesh already owes 800 rupees. Add another 450 rupees?', 'Add 450 rupees for Ramesh?', 'Okay. Add 350 rupees for Ramesh?', 'Added 450 rupees. Ramesh now owes a total of 1,250 rupees.', 'Added 350 rupees. Ramesh now owes a total of 1,150 rupees.', 'This is a new customer. Add 450 rupees for Ramesh?', 'I found these names: Anita, घर. Which one?'],
    ['te-IN', 'Ramesh ఇప్పటికే 800 రూపాయలు బాకీ ఉన్నారు. మరో 450 రూపాయలు చేర్చనా?', 'Ramesh పేరుతో 450 రూపాయలు చేర్చనా?', 'సరే. Ramesh పేరుతో 350 రూపాయలు చేర్చనా?', '450 రూపాయలు చేర్చాను. Ramesh మొత్తం బాకీ ఇప్పుడు 1,250 రూపాయలు.', '350 రూపాయలు చేర్చాను. Ramesh మొత్తం బాకీ ఇప్పుడు 1,150 రూపాయలు.', 'ఇది కొత్త కస్టమర్. Ramesh పేరుతో 450 రూపాయలు చేర్చనా?', 'ఈ పేర్లు కనిపించాయి: Anita, ఇంటి. వీరిలో ఎవరు?'],
  ] as const;
  it.each(scenarios)('%s', (lang, happy, first, correction, committed, corrected, newCustomer, alias) => {
    expect(formatMessage('readback', draft(45000, 80000), lang)).toBe(happy);
    expect(formatMessage('readback', draft(45000), lang)).toBe(first);
    expect(formatMessage('readback_after_correction', draft(35000), lang)).toBe(correction);
    expect(formatMessage('committed', { customerName: 'Ramesh', amountPaise: 45000, balancePaise: 125000 }, lang)).toBe(committed);
    expect(formatMessage('committed', { customerName: 'Ramesh', amountPaise: 35000, balancePaise: 115000 }, lang)).toBe(corrected);
    expect(formatMessage('readback', draft(45000, null, 'new'), lang)).toBe(newCustomer);
    expect(formatMessage('ask_alias', { candidates: [{ alias: 'Anita' }, { alias: lang === 'te-IN' ? 'ఇంటి' : 'घर' }] }, lang)).toBe(alias);
  });
});

describe('safety and sanitization', () => {
  const verbs = { 'hi-IN': ['जोड़ दिए हैं'], 'te-IN': ['చేర్చాను'], 'en-IN': ['Added'] } as const;
  const failures = ['commit_failed', 'commit_uncertain_retrying', 'session_expired', 'cancelled', 'repeat_request', 'repayment_unsupported', 'unsupported_language'] as const;
  for (const language of ['hi-IN', 'te-IN', 'en-IN'] as const) {
    it(`${language} never announces success on failure`, () => {
      for (const key of failures) for (const verb of verbs[language]) expect(formatMessage(key, {}, language)).not.toContain(verb);
    });
    it(`${language} sanitizes all untrusted names`, () => {
      const balance = (customerName: string) => formatMessage('balance', { customerName, balancePaise: 0 }, language);
      expect(balance('Alice\nBob')).toContain('Alice Bob');
      expect(balance('<script>')).not.toMatch(/[<>]/);
      expect(balance('x'.repeat(500))).toContain('x'.repeat(60));
      expect(balance('x'.repeat(500))).not.toContain('x'.repeat(61));
      const generic = { 'hi-IN': 'ग्राहक', 'te-IN': 'కస్టమర్', 'en-IN': 'customer' }[language];
      expect(balance('')).toContain(generic);
      expect(balance('<>!@#$')).toContain(generic);
      expect(balance('Alice')).not.toContain('NaN');
    });
    it(`${language} lists every alias`, () => {
      for (const count of [2, 3]) {
        const names = ['Anita', 'Sunita', 'Rita'].slice(0, count);
        const message = formatMessage('ask_alias', { candidates: names.map(alias => ({ alias })) }, language);
        for (const alias of names) expect(message).toContain(alias);
      }
    });
  }
});
