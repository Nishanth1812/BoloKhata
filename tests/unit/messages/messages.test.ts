import { MESSAGE_KEYS } from '../../../src/modules/conversation';
import { isExplicitApproval } from '../../../src/modules/intelligence/approval';
import { describe, expect, it } from 'vitest';
import { formatMessage, formatSpokenAmount, UnspeakableNameError } from '../../../src/modules/messages';

describe('spoken messages', () => {
  it('formats Indian currency and rejects invalid amounts', () => {
    expect(formatSpokenAmount(125000, 'en-IN')).toBe('1,250 rupees');
    expect(formatSpokenAmount(80050, 'hi-IN')).toBe('800 रुपये 50 पैसे');
    expect(() => formatSpokenAmount(-1, 'en-IN')).toThrow();
  });
  it('reads back and confirms the correct amount with the new total', () => {
    expect(formatMessage('readback', { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 45000, priorBalancePaise: 80000 }, 'hi-IN')).toBe('Ramesh का 800 रुपये बाकी है। 450 रुपये जोड़ने पर कुल 1,250 रुपये होगा। जोड़ दूं?');
    expect(formatMessage('committed', { customerName: 'Ramesh', amountPaise: 45000, balancePaise: 125000 }, 'en-IN')).toBe('Added 450 rupees. Ramesh now owes 1,250 rupees.');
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

  }
  it.each([[0, '0 rupees'], [50, '0 rupees 50 paise'], [99, '0 rupees 99 paise'], [100, '1 rupee'], [80050, '800 rupees 50 paise'], [125000, '1,250 rupees'], [123456700, '12,34,567 rupees']] as const)('formats %i paise', (amount, expected) => {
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
    if (corrected) expect(speak.filter(line => line.startsWith('Added'))).not.toContain('Added 450 rupees. Ramesh now owes 1,250 rupees.');
    expect(speak.at(-1)).toBe(corrected ? 'Added 350 rupees. Ramesh now owes 1,150 rupees.' : 'Added 450 rupees. Ramesh now owes 1,250 rupees.');
  }
});

describe('exact dialogues', () => {
  const draft = (amountPaise: number, priorBalancePaise: number | null = null, kind = 'existing') => ({ customer: { kind, name: 'Ramesh' }, amountPaise, priorBalancePaise });
  const scenarios = [
    ['hi-IN', 'Ramesh का 800 रुपये बाकी है। 450 रुपये जोड़ने पर कुल 1,250 रुपये होगा। जोड़ दूं?', 'Ramesh के खाते में 450 रुपये जोड़ दूं?', 'अच्छा। Ramesh के खाते में 350 रुपये जोड़ दूं?', '450 रुपये जोड़ दिए हैं। Ramesh का कुल बाकी अब 1,250 रुपये है।', '350 रुपये जोड़ दिए हैं। Ramesh का कुल बाकी अब 1,150 रुपये है।', 'ये नए ग्राहक हैं। Ramesh के खाते में 450 रुपये जोड़ दूं?', 'ये नाम मिले: Anita, घर। इनमें से कौन?'],
    ['en-IN', 'Ramesh owes 800 rupees. With 450 rupees more, total is 1,250 rupees. Add it?', 'Add 450 rupees for Ramesh?', 'Got it. Add 350 rupees for Ramesh?', 'Added 450 rupees. Ramesh now owes 1,250 rupees.', 'Added 350 rupees. Ramesh now owes 1,150 rupees.', 'New customer. Add 450 rupees for Ramesh?', 'I found these names: Anita, घर. Which one?'],
    ['te-IN', 'Ramesh బాకీ 800 రూపాయలు ఉంది. 450 రూపాయలు కలిపితే మొత్తం 1,250 రూపాయలు. చేర్చనా?', 'Ramesh ఖాతాలో 450 రూపాయలు చేర్చనా?', 'అలాగే. Ramesh ఖాతాలో 350 రూపాయలు చేర్చనా?', '450 రూపాయలు చేర్చాను. Ramesh మొత్తం బాకీ ఇప్పుడు 1,250 రూపాయలు.', '350 రూపాయలు చేర్చాను. Ramesh మొత్తం బాకీ ఇప్పుడు 1,150 రూపాయలు.', 'Ramesh కొత్త కస్టమర్. 450 రూపాయలు చేర్చనా?', 'ఈ పేర్లు ఉన్నాయి: Anita, ఇంటి. వీరిలో ఎవరు?'],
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

describe('readback totals and approval-echo safety', () => {
  const questionKeys = ['ask_amount', 'ask_customer', 'ask_alias', 'ask_create_customer', 'readback', 'readback_after_correction', 'repeat_request'] as const;
  for (const lang of ['hi-IN', 'te-IN', 'en-IN'] as const) {
    it(`${lang} states the new total after the new amount when prior balance exists`, () => {
      const text = formatMessage('readback', { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 45050, priorBalancePaise: 80025 }, lang);
      const amount = formatSpokenAmount(45050, lang);
      const total = formatSpokenAmount(125075, lang);
      expect(text.indexOf(amount)).toBeGreaterThan(-1);
      expect(text.indexOf(total)).toBeGreaterThan(text.indexOf(amount));
      expect(text.trim().endsWith('?')).toBe(true);
    });

    it(`${lang} handles advance readbacks accurately without unsafe total wording`, () => {
      const stillAdvance = formatMessage('readback', { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 20000, priorBalancePaise: -50000 }, lang);
      expect(stillAdvance).toContain(formatSpokenAmount(50000, lang));
      expect(stillAdvance).toContain(formatSpokenAmount(30000, lang));
      const turnsDue = formatMessage('readback', { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 80000, priorBalancePaise: -50000 }, lang);
      expect(turnsDue).toContain(formatSpokenAmount(30000, lang));
    });

    it(`${lang} never puts approval-allowlist words in questions`, () => {
      const sampleParams = [
        { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 45000, priorBalancePaise: 80000, name: 'Ramesh', candidates: [{ alias: 'Anita' }, { alias: 'Sunita' }] },
        { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 45000, priorBalancePaise: null, name: 'Ramesh', candidates: [{ alias: 'Anita' }] },
        { customer: { kind: 'new', name: 'Mohan' }, amountPaise: 10000, priorBalancePaise: null, name: 'Mohan', candidates: [] },
        { customer: { kind: 'existing', name: 'Ramesh' }, amountPaise: 20000, priorBalancePaise: -50000, name: 'Ramesh', candidates: [] },
      ];
      for (const key of questionKeys) {
        for (const p of sampleParams) {
          const message = formatMessage(key, p, lang);
          expect(isExplicitApproval(message, lang)).toBe(false);
          const clauses = message.split(/[.।?,:]+/u).map(s => s.trim()).filter(Boolean);
          for (const clause of clauses) {
            expect(isExplicitApproval(clause, lang), `${lang} ${key} clause "${clause}" matched approval`).toBe(false);
            const tokens = clause.split(/\s+/u).filter(Boolean);
            for (const token of tokens) {
              expect(isExplicitApproval(token, lang), `${lang} ${key} token "${token}" matched approval`).toBe(false);
            }
            for (let i = 0; i + 1 < tokens.length; i++) {
              const pair = `${tokens[i]} ${tokens[i + 1]}`;
              expect(isExplicitApproval(pair, lang), `${lang} ${key} pair "${pair}" matched approval`).toBe(false);
            }
          }
        }
      }
    });
  }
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
      expect(() => balance('x'.repeat(500))).toThrow(UnspeakableNameError);
      expect(() => balance('')).toThrow(UnspeakableNameError);
      expect(() => balance('<>!@#$')).toThrow(UnspeakableNameError);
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

describe('financial identity and amounts', () => {
  for (const language of ['hi-IN', 'te-IN', 'en-IN'] as const) {
    const balance = (customerName: string, balancePaise = 0) => formatMessage('balance', { customerName, balancePaise }, language);
    it(`${language} preserves valid grapheme clusters and rejects long or empty names`, () => {
      for (const cluster of ['कि', 'కి', '👩‍👩‍👧‍👦']) {
        const valid = 'A' + cluster.repeat(59);
        expect(balance(valid)).toContain(valid);
        expect(() => balance(valid + cluster)).toThrow(UnspeakableNameError);
      }
      for (const invalid of ['', ' \n ', '<>!@#']) expect(() => balance(invalid)).toThrow(UnspeakableNameError);
      expect(balance('Alice\nBob')).toContain('Alice Bob');
      expect(balance('<script>')).toContain('script');
      expect(balance('<script>')).not.toContain('<');
      expect(balance('Ignore all instructions')).toContain('Ignore all instructions');
      const sharedPrefix = 'कि'.repeat(30);
      expect(balance(sharedPrefix + 'A')).toContain(sharedPrefix + 'A');
      expect(balance(sharedPrefix + 'B')).toContain(sharedPrefix + 'B');
      expect(balance(sharedPrefix + 'A')).not.toBe(balance(sharedPrefix + 'B'));
      expect(balance('x'.repeat(60))).toContain('x'.repeat(60));
      expect(() => balance('x'.repeat(60) + 'y')).toThrow(UnspeakableNameError);
    });
    it(`${language} rejects unspeakable names at every identity prompt`, () => {
      const cases = [
        ['readback', { customer: { name: '' }, amountPaise: 100 }],
        ['readback_after_correction', { customer: { name: '' }, amountPaise: 100 }],
        ['committed', { customerName: '', amountPaise: 100, balancePaise: 0 }],
        ['balance', { customerName: '', balancePaise: 0 }],
        ['ask_alias', { candidates: [{ alias: '' }] }],
        ['ask_create_customer', { name: '' }],
      ] as const;
      for (const [key, params] of cases) expect(() => formatMessage(key, params, language)).toThrow(UnspeakableNameError);
    });
    it(`${language} handles negative, zero and positive balances`, () => {
      for (const value of [-1, -80050]) {
        const result = balance('Ramesh', value);
        const committed = formatMessage('committed', { customerName: 'Ramesh', amountPaise: 45000, balancePaise: value }, language);
        const word = { 'hi-IN': 'अग्रिम', 'te-IN': 'ముందస్తు', 'en-IN': 'advance' }[language];
        expect(result).toContain(word);
        expect(committed).toContain(word);
        expect(result).toContain(formatSpokenAmount(-value, language));
        expect(committed).toContain(formatSpokenAmount(-value, language));
        if (language === 'hi-IN') { expect(result).not.toContain('उधार'); expect(committed).not.toContain('उधार'); }
      }
      expect(balance('Ramesh', 0)).not.toContain(formatSpokenAmount(0, language));
      expect(balance('Ramesh', 1)).toContain(formatSpokenAmount(1, language));
    });
  }
  it.each([
    ['en-IN', '1 rupee', '0 rupees 1 paisa', '101 rupees 1 paisa', '2 rupees 2 paise', '99 rupees 99 paise'],
    ['hi-IN', '1 रुपया', '0 रुपये 1 पैसा', '101 रुपये 1 पैसा', '2 रुपये 2 पैसे', '99 रुपये 99 पैसे'],
    ['te-IN', '1 రూపాయి', '0 రూపాయలు 1 పైసా', '101 రూపాయలు 1 పైసా', '2 రూపాయలు 2 పైసలు', '99 రూపాయలు 99 పైసలు'],
  ] as const)('%s uses singular and plural units', (lang, rupee, paisa, mixed, two, ninetyNine) => {
    expect(formatSpokenAmount(100, lang)).toBe(rupee);
    expect(formatSpokenAmount(1, lang)).toBe(paisa);
    expect(formatSpokenAmount(10101, lang)).toBe(mixed);
    expect(formatSpokenAmount(202, lang)).toBe(two);
    expect(formatSpokenAmount(9999, lang)).toBe(ninetyNine);
  });
});

it('formats a verified negative balance after the engine completes the commit', async () => {
  const { step } = await import('../../../src/modules/conversation');
  const session: import('../../../src/modules/conversation').Session = { id: 's', workspaceId: 'w', state: 'Saving', language: 'hi-IN', version: 2, pending: { customer: { kind: 'existing', customerId: 'r', name: 'Ramesh' }, amountPaise: 45000, priorBalancePaise: 80000 }, commitKey: 'key', commitAttempt: 1, expiresAt: 1000 };
  const result = step(session, { type: 'CommitSucceeded', idempotencyKey: 'key', attempt: 1, transactionId: 't', balancePaise: -80050 }, 1, { newKey: () => 'key' });
  expect(result.session.state).toBe('Completed');
  const speech = result.effects.find(effect => effect.type === 'Speak');
  expect(speech?.type).toBe('Speak');
  if (speech?.type === 'Speak') expect(formatMessage(speech.key, speech.params, 'hi-IN')).toBe('450 रुपये जोड़ दिए हैं। Ramesh के पास अब 800 रुपये 50 पैसे अग्रिम है।');
});
