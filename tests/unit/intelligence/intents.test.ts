import { expect, it } from 'vitest';
import { parseIntent } from '@/modules/intelligence/intents';
const valid = { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 45000, language: 'hi-IN', missing_fields: [] };
it('validates untrusted output strictly', () => {
  expect(parseIntent(valid).ok).toBe(true);
  for (const value of [null, { ...valid, amount_paise: -1 }, { ...valid, amount_paise: 1.1 }, { ...valid, extra: 'injection' }, { ...valid, language: 'xx' }]) expect(parseIntent(value)).toEqual({ ok: false });
  expect(parseIntent({ ...valid, intent: 'record_repayment', language: 'other' }).ok).toBe(true);
});
