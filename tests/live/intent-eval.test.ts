import { describe, it } from 'vitest';
import fixtures from '../fixtures/utterances.json';
import { createIntentParser } from '@/modules/intelligence/parser';

describe.skipIf(process.env.RUN_LIVE_INTENT_EVAL !== '1' || !process.env.OPENROUTER_API_KEY)('live intent evaluation', () => {
  it('reports intent and field accuracy', async () => {
    const parser = createIntentParser({ apiKey: process.env.OPENROUTER_API_KEY! });
    const counts: Record<string, { total: number; correct: number }> = {};
    let exact = 0;
    for (const fixture of fixtures) {
      const result = await parser.parseUtterance({ transcript: fixture.transcript, state: fixture.state as import('@/modules/conversation').State, expectsConfirmation: fixture.expectsConfirmation as 'commit' | 'create_customer' | null, pending: fixture.pending ?? undefined, language: fixture.language as 'hi-IN' | 'te-IN' | 'en-IN' });
      const count = counts[fixture.expected.intent] ??= { total: 0, correct: 0 };
      count.total++;
      if (result.ok && result.intent.intent === fixture.expected.intent) count.correct++;
      if (result.ok && JSON.stringify(result.intent) === JSON.stringify(fixture.expected)) exact++;
    }
    console.info('Intent accuracy', counts, 'exact field accuracy', exact / fixtures.length);
  }, 600000);
});
