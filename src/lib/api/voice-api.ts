import { z } from 'zod';
import type { Language } from '@/lib/audio/types';

export const draftViewSchema = z.object({
  customerName: z.string().min(1),
  amountPaise: z.number().int().positive().safe(),
  priorBalancePaise: z.number().int().safe().nullable(),
  isNewCustomer: z.boolean(),
});

export type DraftView = z.infer<typeof draftViewSchema>;

/** Mirrors SessionView from the voice API README. Only the fields the screen uses are required. */
export const sessionViewSchema = z.object({
  sessionId: z.string().min(1),
  state: z.enum(['Idle', 'Listening', 'Processing', 'Clarification', 'AwaitingConfirmation', 'Saving', 'Completed', 'Cancelled', 'Error']),
  version: z.number().int().nonnegative(),
  language: z.enum(['hi-IN', 'te-IN', 'en-IN']),
  transcript: z.string().nullable(),
  reply: z.object({ text: z.string() }).nullable(),
  audio: z.object({ mimeType: z.string(), base64: z.string() }).nullable().optional(),
  committedTransactionId: z.string().nullable(),
  draft: draftViewSchema.nullable().optional(),
  balance: z.object({ customerName: z.string(), amountPaise: z.number().int() }).optional(),
  listenAfterSpeak: z.boolean(),
});

export type SessionView = z.infer<typeof sessionViewSchema>;

/** Client-side failure categories. Response bodies are never shown; the screen writes its own copy. */
export type VoiceFailure =
  | 'network'
  | 'unauthorized'
  | 'session_not_found'
  | 'session_expired'
  | 'session_closed'
  | 'version_conflict'
  | 'not_configured'
  | 'rate_limited'
  | 'server';

export type VoiceApiResult = { ok: true; view: SessionView } | { ok: false; failure: VoiceFailure };

export function startSession(language: Language): Promise<VoiceApiResult> {
  return request('/api/voice/session', { method: 'POST', body: { language } });
}

export function sendTurn(input: { sessionId: string; version: number; transcript: string }): Promise<VoiceApiResult> {
  return request('/api/voice/turn', { method: 'POST', body: input });
}

export function getSession(sessionId: string): Promise<VoiceApiResult> {
  return request(`/api/voice/session/${encodeURIComponent(sessionId)}`, { method: 'GET' });
}

async function request(url: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<VoiceApiResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      cache: 'no-store',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, failure: 'network' };
  }
  if (!response.ok) {
    const code = await readErrorCode(response);
    return { ok: false, failure: failureFor(response.status, code) };
  }
  const body: unknown = await response.json().catch(() => null);
  const parsed = sessionViewSchema.safeParse(body);
  if (!parsed.success) return { ok: false, failure: 'server' };
  return { ok: true, view: parsed.data };
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body !== 'object' || body === null || !('error' in body)) return undefined;
  const error = body.error;
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

function failureFor(status: number, code: string | undefined): VoiceFailure {
  switch (status) {
    case 401: return 'unauthorized';
    case 404: return 'session_not_found';
    case 410: return 'session_expired';
    case 409: return code === 'session_closed' ? 'session_closed' : 'version_conflict';
    case 429: return 'rate_limited';
    case 503: return 'not_configured';
    default: return 'server';
  }
}
