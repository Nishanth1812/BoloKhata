import { expect, it } from 'vitest';
import { parseIntent } from '@/modules/intelligence/intents';
import fixtures from '../../fixtures/utterances.json';
it('contains uniquely identified, valid multilingual examples', () => {
  expect(new Set(fixtures.map(x => x.id)).size).toBe(fixtures.length);
  expect(fixtures.length).toBeGreaterThanOrEqual(60);
  for (const language of ['hi-IN', 'te-IN', 'en-IN']) expect(fixtures.filter(x => x.language === language).length).toBeGreaterThan(0);
  for (const fixture of fixtures) { expect(parseIntent(fixture.expected).ok).toBe(true); if (fixture.language === 'te-IN') expect(fixture.needsNativeReview).toBe(true); }
});
