// Real PostgreSQL concurrency checks. Runs only when PG_TEST_URL points at a DISPOSABLE database
// whose name ends in `_test`. The schema is recreated from drizzle/*.sql on every run.
// Example: PG_TEST_URL=postgres://postgres:test@127.0.0.1:55432/bolokhata_test
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { customers, transactions } from '../../src/db/schema';
import { createLedgerRepository } from '../../src/db/ledger-repository';
import { RepaymentExceedsBalanceError, UniqueIdempotencyKeyError } from '../../src/modules/ledger';

const url = process.env.PG_TEST_URL;
const enabled = Boolean(url);

describe.skipIf(!enabled)('real PostgreSQL row locking and idempotency', () => {
  // Two independent pools, each capped at one connection, so the two writers are truly concurrent sessions.
  let a: Pool, b: Pool, admin: Pool;
  let workspace: string, customer: string;

  beforeAll(async () => {
    if (!url!.endsWith('_test') && !new URL(url!).pathname.endsWith('_test')) throw new Error('PG_TEST_URL must name a *_test database');
    admin = new Pool({ connectionString: url, max: 1 });
    await admin.query('drop schema public cascade; create schema public;');
    for (const file of (await readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) {
      const sql = (await readFile(`drizzle/${file}`, 'utf8')).split('--> statement-breakpoint').join('\n');
      await admin.query(sql);
    }
    a = new Pool({ connectionString: url, max: 1 });
    b = new Pool({ connectionString: url, max: 1 });
  }, 60000);

  afterAll(async () => {
    await a?.end(); await b?.end(); await admin?.end();
  });

  async function seedCustomerWithCredit(creditPaise: number) {
    workspace = randomUUID(); customer = randomUUID();
    const db = drizzle(admin);
    await db.insert(customers).values({ id: customer, workspaceId: workspace, name: 'Ramesh', alias: null, createdAt: new Date() });
    await db.insert(transactions).values({ id: randomUUID(), workspaceId: workspace, customerId: customer, type: 'CREDIT',
      amountPaise: BigInt(creditPaise), idempotencyKey: `seed-${randomUUID()}`, createdAt: new Date() });
  }

  const repoOn = (pool: Pool) => createLedgerRepository(drizzle(pool));
  const repayment = (amountPaise: number) => ({ id: randomUUID(), customerId: customer, type: 'REPAYMENT' as const,
    amountPaise, idempotencyKey: `rep-${randomUUID()}`, createdAt: new Date() });

  async function balance(): Promise<number> {
    const { rows } = await admin.query(
      `select coalesce(sum(case when type='CREDIT' then amount_paise else -amount_paise end),0)::text as b
       from transactions where workspace_id=$1 and customer_id=$2`, [workspace, customer]);
    return Number(rows[0].b);
  }

  it('two concurrent repayments that together exceed the balance: exactly one commits', async () => {
    await seedCustomerWithCredit(10_000);
    const results = await Promise.allSettled([
      repoOn(a).insertTransaction(workspace, repayment(8_000)),
      repoOn(b).insertTransaction(workspace, repayment(8_000)),
    ]);
    const rejected = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(RepaymentExceedsBalanceError);
    expect(await balance()).toBe(2_000);
  });

  it('two concurrent writes with the same idempotency key: one row, the other is reported as a duplicate', async () => {
    await seedCustomerWithCredit(10_000);
    const key = `dup-${randomUUID()}`;
    const first = { ...repayment(1_000), idempotencyKey: key };
    const second = { ...repayment(1_000), idempotencyKey: key };
    const results = await Promise.allSettled([
      repoOn(a).insertTransaction(workspace, first),
      repoOn(b).insertTransaction(workspace, second),
    ]);
    const rejected = results.filter(r => r.status === 'rejected') as PromiseRejectedResult[];
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(UniqueIdempotencyKeyError);
    const { rows } = await admin.query('select count(*)::int as n from transactions where idempotency_key=$1', [key]);
    expect(rows[0].n).toBe(1);
  });

  it('a credit and a repayment racing on one customer both commit with the correct final balance', async () => {
    await seedCustomerWithCredit(10_000);
    const credit = { ...repayment(5_000), type: 'CREDIT' as const };
    await Promise.all([
      repoOn(a).insertTransaction(workspace, credit),
      repoOn(b).insertTransaction(workspace, repayment(3_000)),
    ]);
    expect(await balance()).toBe(12_000);
  });
});
