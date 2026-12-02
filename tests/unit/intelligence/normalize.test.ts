import { expect, it } from 'vitest';
import { normalize } from '@/modules/intelligence/normalize';
import type { Intent } from '@/modules/intelligence/intents';
const intent: Intent = { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 100, language: 'hi-IN', missing_fields: [] };
it.each([0, -1, 1.5, 100000001])('rejects out of range amount %s directly', amount => {
  expect(normalize({ ...intent, amount_paise: amount }, 'Idle')).toBeNull();
});
it('accepts paise and cleans names', () => {
  expect(normalize({ ...intent, amount_paise: 125, customer_name: ' < A\u0000> ' }, 'Idle')).toMatchObject({ customer_name: 'A', amount_paise: 125 });
});
