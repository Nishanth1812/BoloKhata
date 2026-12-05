import { SpeechError } from './errors';

export const DEFAULT_TIMEOUT_MS = 15_000;

type FetchFn = typeof fetch;

/**
 * POSTs with an AbortController timeout and parses a JSON body. Non-2xx bodies are never read,
 * so provider text cannot leak into errors; every failure becomes a fixed-code SpeechError.
 */
export async function postJson(
  fetchFn: FetchFn,
  url: string,
  init: Omit<RequestInit, 'signal'>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetchFn(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new SpeechError('provider_error');
    try {
      return await response.json();
    } catch {
      throw new SpeechError('invalid_response');
    }
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    throw new SpeechError(timedOut ? 'timeout' : 'provider_error');
  } finally {
    clearTimeout(timer);
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}
