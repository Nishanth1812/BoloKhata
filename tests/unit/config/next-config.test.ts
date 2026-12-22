import { describe, expect, it } from 'vitest';
import nextConfig from '../../../next.config';

function parseCsp(value: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of value.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...tokens] = trimmed.split(/\s+/);
    if (name) directives.set(name, tokens);
  }
  return directives;
}

describe('next.config', () => {
  it('disables the X-Powered-By header', () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it('sets security headers on all routes while keeping mic, WASM, and blob playback working', async () => {
    const rules = await nextConfig.headers?.();
    const allRoutes = rules?.find((rule) => rule.source === '/(.*)');
    expect(allRoutes).toBeDefined();

    const byKey = new Map(allRoutes!.headers.map((h) => [h.key, h.value]));
    expect(byKey.get('X-Content-Type-Options')).toBe('nosniff');
    expect(byKey.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(byKey.get('X-Frame-Options')).toBe('DENY');

    const permissions = byKey.get('Permissions-Policy') ?? '';
    expect(permissions).toContain('microphone=(self)');
    expect(permissions).toContain('camera=()');
    expect(permissions).toContain('geolocation=()');

    const cspValue = byKey.get('Content-Security-Policy');
    expect(cspValue).toBeDefined();
    const csp = parseCsp(cspValue!);

    expect(csp.get('default-src')).toContain("'self'");
    expect(csp.get('script-src')).toContain("'self'");
    expect(csp.get('script-src')).toContain("'unsafe-inline'");
    expect(csp.get('script-src')).toContain("'wasm-unsafe-eval'");
    expect(csp.get('script-src')).toContain('blob:');
    expect(csp.get('script-src')).not.toContain("'unsafe-eval'");
    expect(csp.get('style-src')).toContain("'self'");
    expect(csp.get('style-src')).toContain("'unsafe-inline'");
    expect(csp.get('img-src')).toEqual(expect.arrayContaining(["'self'", 'data:', 'blob:']));
    expect(csp.get('media-src')).toEqual(expect.arrayContaining(["'self'", 'blob:']));
    expect(csp.get('worker-src')).toEqual(expect.arrayContaining(["'self'", 'blob:']));
    expect(csp.get('connect-src')).toEqual(expect.arrayContaining(["'self'", 'blob:', 'data:']));
    expect(csp.get('font-src')).toEqual(expect.arrayContaining(["'self'", 'data:']));
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.has('upgrade-insecure-requests')).toBe(false);
  });

  it('caches /vad assets without immutable since filenames are not content-hashed', async () => {
    const rules = await nextConfig.headers?.();
    const vadRule = rules?.find((rule) => rule.source === '/vad/:path*');
    expect(vadRule).toBeDefined();

    const cacheControl = vadRule!.headers.find((h) => h.key === 'Cache-Control')?.value;
    expect(cacheControl).toBe('public, max-age=86400, stale-while-revalidate=604800');
    expect(cacheControl).not.toContain('immutable');
  });
});
