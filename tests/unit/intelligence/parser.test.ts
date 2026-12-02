import { describe, it, expect, vi } from 'vitest';
import { createIntentParser } from '@/modules/intelligence/parser';

const input = { transcript: 'Ramesh ko 450 rupaye udhaar diya', language: 'hi-IN' as const, state: 'Idle' };
const intent = { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 45000, language: 'hi-IN', missing_fields: [] };
function response(value: unknown, status = 200) { return new Response(JSON.stringify({ model: 'test', choices: [{ message: { content: typeof value === 'string' ? value : JSON.stringify(value) } }] }), { status }); }
function setup(value: unknown) { const mock = vi.fn<typeof fetch>().mockResolvedValue(response(value)); return { mock, parser: createIntentParser({ apiKey: 'secret', fetch: mock }) }; }
describe('intent parser', () => {
  it('sends structured data and normalizes missing fields', async () => {
    const { mock, parser } = setup({ ...intent, customer_name: null, missing_fields: [] });
    const result = await parser.parseUtterance(input);
    expect(result).toMatchObject({ ok: true, intent: { missing_fields: ['customer_name'] } });
    const [url, init] = mock.mock.calls[0]; expect(url).toContain('/chat/completions');
    const body = JSON.parse(String(init?.body)); expect(body.temperature).toBe(0.1); expect(body.provider.require_parameters).toBe(true); expect(body.response_format.json_schema.strict).toBe(true); expect(body.models.length).toBeGreaterThan(1); expect(body.messages[1].content).toContain(input.transcript); expect(String(init?.body)).not.toContain('secret');
  });
  it('rejects invalid json after one retry and accepts fences', async () => {
    const a = setup('bad'); expect(await a.parser.parseUtterance(input)).toEqual({ ok: false, reason: 'invalid_output' }); expect(a.mock).toHaveBeenCalledTimes(2);
    const b = setup('```json\n' + JSON.stringify(intent) + '\n```'); expect((await b.parser.parseUtterance(input)).ok).toBe(true);
  });
  it.each([0, -1, 1.5, 100000001])('rejects invalid amount %s', async amount => { expect(await setup({ ...intent, amount_paise: amount }).parser.parseUtterance(input)).toEqual({ ok: false, reason: 'invalid_output' }); });
  it('gates confirmation', async () => { expect(await setup({ ...intent, intent: 'confirm_transaction' }).parser.parseUtterance(input)).toMatchObject({ intent: { intent: 'unknown' } }); });
  it('rejects invalid schema', async () => { expect(await setup({ ...intent, extra: true }).parser.parseUtterance(input)).toEqual({ ok: false, reason: 'invalid_output' }); });
  it('does not call network for empty or long transcripts', async () => { const a = setup(intent); for (const transcript of [' ', 'a'.repeat(501)]) expect(await a.parser.parseUtterance({ ...input, transcript })).toEqual({ ok: false, reason: 'empty_transcript' }); expect(a.mock).not.toHaveBeenCalled(); });
  it.each([[429, 'rate_limited'], [401, 'unauthorized'], [403, 'unauthorized']] as const)('maps %s', async (status, reason) => { const mock = vi.fn<typeof fetch>().mockResolvedValue(response({}, status)); expect(await createIntentParser({ apiKey: 'secret', fetch: mock }).parseUtterance(input)).toEqual({ ok: false, reason }); expect(mock).toHaveBeenCalledTimes(1); });
  it('maps network failures without exposing errors', async () => { const mock = vi.fn<typeof fetch>().mockRejectedValue(new Error('secret')); expect(await createIntentParser({ apiKey: 'secret', fetch: mock }).parseUtterance(input)).toEqual({ ok: false, reason: 'network' }); });
});
