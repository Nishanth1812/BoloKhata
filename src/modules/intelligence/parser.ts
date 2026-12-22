/**
 * The integration derives expectsConfirmation from the session: AwaitingConfirmation means
 * commit; Clarification with createName means create_customer; otherwise null. Recognition
 * must be suppressed during assistant playback. A transcript alone cannot prove who spoke.
 */
import { parseIntent, type Intent } from './intents';
import { normalize } from './normalize';
import { buildRequest, DEFAULT_MODEL, type ParserInput } from './prompt';

const ENDPOINT = 'https://api.sarvam.ai/v1/chat/completions';
const DEFAULT_TIMEOUT_MS = 5000;

export type ParseResult = { ok: true; intent: Intent; model: string } | { ok: false; reason: 'invalid_output' | 'rate_limited' | 'timeout' | 'network' | 'empty_transcript' | 'transcript_too_long' | 'unauthorized' };
export function createIntentParser(options: { apiKey: string; fetch?: typeof fetch; model?: string; timeoutMs?: number; now?: () => number }) {
  return { async parseUtterance(input: ParserInput): Promise<ParseResult> {
    const transcript = input.transcript.replace(/[\p{Cc}]/gu, '').trim();
    if (!transcript) return { ok: false, reason: 'empty_transcript' };
    if (transcript.length > 500) return { ok: false, reason: 'transcript_too_long' };
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      try {
        const response = await (options.fetch ?? fetch)(ENDPOINT, { method: 'POST', headers: { 'api-subscription-key': options.apiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(buildRequest({ ...input, transcript }, options.model ?? DEFAULT_MODEL)), signal: controller.signal });
        if (response.status === 429) return { ok: false, reason: 'rate_limited' };
        if (response.status === 401 || response.status === 403) return { ok: false, reason: 'unauthorized' };
        if (!response.ok) return { ok: false, reason: 'network' };
        let data: unknown;
        try { data = await response.json(); } catch { if (!attempt) continue; return { ok: false, reason: 'invalid_output' }; }
        const envelope = data as { model?: unknown; choices?: { message?: { content?: unknown } }[] };
        const content = envelope?.choices?.[0]?.message?.content;
        let value: unknown;
        try { if (typeof content !== 'string') throw new Error(); value = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); } catch { if (!attempt) continue; return { ok: false, reason: 'invalid_output' }; }
        const parsed = parseIntent(value);
        if (!parsed.ok) return { ok: false, reason: 'invalid_output' };
        const intent = normalize(parsed.intent, { ...input, transcript });
        if (!intent) return { ok: false, reason: 'invalid_output' };
        if (options.apiKey && JSON.stringify(intent).includes(options.apiKey)) return { ok: false, reason: 'invalid_output' };
        return { ok: true, intent, model: typeof envelope.model === 'string' && !envelope.model.includes(options.apiKey) ? envelope.model : '' };
      } catch { return { ok: false, reason: timedOut ? 'timeout' : 'network' }; } finally { clearTimeout(timer); }
    }
    return { ok: false, reason: 'invalid_output' };
  } };
}
