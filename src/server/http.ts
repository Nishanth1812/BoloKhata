import type { z } from 'zod';
import { VoiceError } from '@/modules/voice/errors';
import type { SessionView } from '@/modules/voice/service';
import { HttpError, NotConfiguredError } from './errors';

export const MAX_BODY_BYTES = 8 * 1024;
/** Transcribe turns carry ~1 MiB of base64 audio (~1.4 MB of characters), so they get their own limit. */
export const MAX_TRANSCRIBE_BODY_BYTES = 1_500_000;
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

export function errorResponse(status: number, code: string, message: string, extra: Record<string, unknown> = {}): Response {
  return jsonResponse({ error: { code, message }, ...extra }, status);
}

/** Maps any thrown value to a fixed, client-safe response. Stacks, DB and provider text never leave the server. */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof NotConfiguredError) return errorResponse(503, 'not_configured', 'Service is not configured.');
  if (error instanceof HttpError) return errorResponse(error.status, error.code, error.message);
  if (error instanceof VoiceError) {
    switch (error.code) {
      case 'session_not_found': return errorResponse(404, error.code, error.message);
      case 'session_expired': return errorResponse(410, error.code, error.message);
      case 'session_closed': return errorResponse(409, error.code, error.message);
      case 'version_conflict': return errorResponse(409, error.code, error.message, error.current ? { session: error.current as SessionView } : {});
    }
  }
  console.error('api_error', error instanceof Error ? error.name : 'unknown');
  return errorResponse(500, 'internal_error', 'Something went wrong. Please try again.');
}

/** Reads a JSON body under a byte limit before parsing, then validates it strictly. */
export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes = MAX_BODY_BYTES): Promise<T> {
  const type = request.headers.get('content-type') ?? '';
  if (!/^application\/json(\s*;|$)/i.test(type.trim())) throw new HttpError(415, 'unsupported_media_type', 'Send a JSON body.');
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > maxBytes) throw new HttpError(413, 'payload_too_large', 'Request body is too large.');
  const bytes = await readLimited(request, maxBytes);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new HttpError(400, 'invalid_request', 'Request body is invalid.');
  return parsed.data;
}

async function readLimited(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError(413, 'payload_too_large', 'Request body is too large.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

/** Client address for rate limiting only. The header is client-supplied, so this is best effort. */
export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'unknown';
}
