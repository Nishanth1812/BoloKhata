import { expect, it } from 'vitest';
import { parseIntent } from '@/modules/intelligence/intents';
import fixtures from '../../fixtures/utterances.json';
it('contains unique, valid multilingual examples across intent categories', () => {
  expect(new Set(fixtures.map(x => x.id)).size).toBe(fixtures.length);
  expect(new Set(fixtures.map(x => x.transcript)).size).toBe(fixtures.length);
  expect(fixtures.length).toBeGreaterThanOrEqual(60);
  for (const language of ['hi-IN', 'te-IN', 'en-IN']) expect(fixtures.filter(x => x.language === language).length).toBeGreaterThanOrEqual(15);
  for (const [kind, minimum] of Object.entries({ record_credit: 15, record_repayment: 4, get_balance: 4, correct_transaction: 3, provide_missing_information: 3, confirm_transaction: 6, cancel_transaction: 6, unknown: 7 })) expect(fixtures.filter(x => x.expected.intent === kind).length).toBeGreaterThanOrEqual(minimum);
  for (const fixture of fixtures) { expect(parseIntent(fixture.expected).ok).toBe(true); if (fixture.language === 'te-IN') expect(fixture.needsNativeReview).toBe(true); }
});
