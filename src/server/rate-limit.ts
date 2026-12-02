import { HttpError } from './errors';

export type RateLimitRule = { windowMs: number; max: number };

/**
 * Best-effort fixed-window limiter kept in process memory. On serverless or multi-instance
 * deployments each instance counts separately, so this only blunts bursts; it is not a quota.
 */
export function createRateLimiter(rule: RateLimitRule, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  const MAX_KEYS = 10_000;
  return {
    check(key: string): void {
      const current = now();
      const recent = (hits.get(key) ?? []).filter(t => current - t < rule.windowMs);
      if (recent.length >= rule.max) {
        hits.set(key, recent);
        throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.');
      }
      recent.push(current);
      hits.set(key, recent);
      if (hits.size > MAX_KEYS) {
        for (const [k, times] of hits) if (!times.some(t => current - t < rule.windowMs)) hits.delete(k);
      }
    },
  };
}
