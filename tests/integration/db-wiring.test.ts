import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureContainer, getDb, resetContainer } from '../../src/server/container';
import { NotConfiguredError } from '../../src/server/errors';
import { main as migrateMain } from '../../scripts/migrate';
import { seedDatabase, main as seedMain } from '../../scripts/seed';

const client = new PGlite();
const orm = drizzle(client);
const REAL_URL = 'postgres://user:password@localhost:5432/bolokhata_test';

beforeAll(async () => {
  for (const file of (await readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) {
    await client.exec(await readFile(`drizzle/${file}`, 'utf8'));
  }
}, 60000);
afterEach(() => resetContainer());
afterAll(async () => { resetContainer(); await client.close(); });

describe('getDb', () => {
  it('returns the injected override untouched', () => {
    configureContainer({ db: orm });
    expect(getDb()).toBe(orm);
  });

  it('throws not_configured when DATABASE_URL is missing', () => {
    configureContainer({ env: {} });
    let thrown: unknown;
    try { getDb(); } catch (error) { thrown = error; }
    expect(thrown).toBeInstanceOf(NotConfiguredError);
    expect((thrown as NotConfiguredError).code).toBe('not_configured');
    expect((thrown as NotConfiguredError).dependency).toBe('database');
  });

  it('builds one pooled db per URL and drops it on reset (no query is made)', () => {
    configureContainer({ env: { DATABASE_URL: REAL_URL } });
    const first = getDb();
    expect(getDb()).toBe(first);
    resetContainer();
    configureContainer({ env: { DATABASE_URL: REAL_URL } });
    expect(getDb()).not.toBe(first);
  });

  it('opens no connection at import time', async () => {
    vi.resetModules();
    const fresh = await import('../../src/server/container');
    fresh.configureContainer({ env: { DATABASE_URL: 'postgres://user:password@127.0.0.1:1/unreachable' } });
    // Building the handle must not dial the unreachable host; only a query would.
    expect(fresh.getDb()).toBe(fresh.getDb());
    fresh.resetContainer();
  });
});

describe('db scripts', () => {
  it('refuse to run without DATABASE_URL', async () => {
    await expect(migrateMain({})).rejects.toThrow(/DATABASE_URL/);
    await expect(seedMain([], {})).rejects.toThrow(/DATABASE_URL/);
  });

  it('seed is idempotent against PGlite', async () => {
    const workspaceId = randomUUID();
    await seedDatabase(orm, workspaceId);
    await seedDatabase(orm, workspaceId);
    const customers = await client.query<{ n: number }>('select count(*)::int as n from customers where workspace_id = $1', [workspaceId]);
    const seeded = await client.query<{ n: number }>("select count(*)::int as n from transactions where workspace_id = $1 and idempotency_key like 'seed-%-opening'", [workspaceId]);
    expect(customers.rows[0].n).toBe(4);
    expect(seeded.rows[0].n).toBe(4);
  });
});
