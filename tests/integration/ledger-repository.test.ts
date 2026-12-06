// Manual verification against a DISPOSABLE PostgreSQL database, using two connections:
// Seed 100. A locks the customer and inserts repayment 80 without committing; B's
// repayment 80 must wait. Commit A: B must see 20 and reject. Repeat with A
// rolling back, and with credit versus repayment in both lock orders. Verify the
// production driver's 23505 error includes the constraint name, including Neon
// HTTP and WebSocket drivers. PGlite cannot prove these concurrency properties.
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { customers, transactions } from '../../src/db/schema';
import { createLedgerRepository } from '../../src/db/ledger-repository';
import { BalanceLimitExceededError, CustomerNotFoundError, IdempotencyKeyConflictError, MAX_AMOUNT_PAISE, recordTransaction, RepaymentExceedsBalanceError, UniqueIdempotencyKeyError } from '../../src/modules/ledger';

const client = new PGlite();
const queries: string[] = [];
const db = drizzle(client, { logger: { logQuery(query) { queries.push(query.toLowerCase()); } } });
const repo = createLedgerRepository(db);
let workspace: string, other: string, customer: string, foreign: string;
beforeAll(async () => {
  for (const file of (await readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) await client.exec(await readFile(`drizzle/${file}`, 'utf8'));
}, 60000);
afterAll(async () => { await client.close(); });
beforeEach(async () => {
  await client.exec('delete from transactions; delete from customers');
  workspace = randomUUID(); other = randomUUID(); customer = randomUUID(); foreign = randomUUID();
  await db.insert(customers).values([{ id: customer, workspaceId: workspace, name: 'Ramesh' }, { id: foreign, workspaceId: other, name: 'Other' }]);
});
const record = (amountPaise: number, options: { workspaceId?: string; customerId?: string; type?: 'CREDIT' | 'REPAYMENT'; idempotencyKey?: string } = {}) => recordTransaction(repo, { workspaceId: workspace, customerId: customer, type: 'CREDIT', amountPaise, idempotencyKey: randomUUID(), ...options });

it('derives seeded balances and reloads persisted rows', async () => {
  await record(80000); const added = await record(45000);
  expect(added.balanceAfterPaise).toBe(125000);
  const reloaded = createLedgerRepository(db);
  expect((await reloaded.listByCustomer(workspace, customer)).reduce((sum, tx) => sum + tx.amountPaise, 0)).toBe(added.balanceAfterPaise);
  await record(80000, { workspaceId: other, customerId: foreign });
  expect((await record(35000, { workspaceId: other, customerId: foreign })).balanceAfterPaise).toBe(115000);
});
it('replays identical keys and rejects different amounts', async () => {
  const key = randomUUID(); await record(100, { idempotencyKey: key });
  expect((await record(100, { idempotencyKey: key })).replayed).toBe(true);
  await expect(record(101, { idempotencyKey: key })).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(1);
});
it('isolates reads and permits the same key in different workspaces', async () => {
  const key = randomUUID(); await record(100, { workspaceId: other, customerId: foreign, idempotencyKey: key });
  expect(await repo.findByIdempotencyKey(workspace, key)).toBeNull();
  expect(await repo.listByCustomer(workspace, foreign)).toEqual([]);
  expect((await record(100, { idempotencyKey: key })).replayed).toBe(false);
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(1);
  await expect(record(100, { customerId: foreign })).rejects.toBeInstanceOf(CustomerNotFoundError);
  expect(await db.select().from(transactions)).toHaveLength(2);
});
it('maps unique violation after rollback and allows subsequent reads', async () => {
  const first = await record(100);
  await expect(repo.insertTransaction(workspace, { ...first.transaction, id: randomUUID() })).rejects.toBeInstanceOf(UniqueIdempotencyKeyError);
  expect(await repo.findByIdempotencyKey(workspace, first.transaction.idempotencyKey)).toEqual(first.transaction);
});
it('rejects excess repayments and serializes concurrent repayments', async () => {
  await record(100);
  await expect(record(101, { type: 'REPAYMENT' })).rejects.toBeInstanceOf(RepaymentExceedsBalanceError);
  // PGlite serializes queries on one connection; this does not prove PostgreSQL row locking.
  const results = await Promise.allSettled([record(80, { type: 'REPAYMENT' }), record(80, { type: 'REPAYMENT' })]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter(r => r.status === 'rejected' && r.reason instanceof RepaymentExceedsBalanceError)).toHaveLength(1);
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(2);
});
it('round trips the maximum amount and rejects unsafe balances', async () => {
  await record(MAX_AMOUNT_PAISE);
  expect((await repo.listByCustomer(workspace, customer))[0].amountPaise).toBe(MAX_AMOUNT_PAISE);
  await db.insert(transactions).values({ workspaceId: workspace, customerId: customer, type: 'CREDIT', amountPaise: BigInt(Number.MAX_SAFE_INTEGER - MAX_AMOUNT_PAISE), idempotencyKey: randomUUID() });
  await expect(record(1)).rejects.toBeInstanceOf(BalanceLimitExceededError);
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(2);
});

const entry = (amountPaise = 1) => ({ id: randomUUID(), customerId: customer, type: 'CREDIT' as const, amountPaise, idempotencyKey: randomUUID(), createdAt: new Date() });

it('rejects invalid amounts before issuing any database query', async () => {
  for (const amount of [1.5, NaN, Infinity, 0, -1, Number.MAX_SAFE_INTEGER + 1, MAX_AMOUNT_PAISE + 1]) {
    queries.length = 0;
    await expect(repo.insertTransaction(workspace, entry(amount))).rejects.toBeInstanceOf(RangeError);
    expect(queries).toEqual([]);
  }
});
it('enforces customer ownership at the adapter boundary', async () => {
  await expect(repo.insertTransaction(workspace, { ...entry(), customerId: foreign })).rejects.toBeInstanceOf(CustomerNotFoundError);
  expect(await db.select().from(transactions)).toHaveLength(0);
});
it('enforces both balance limits at the adapter boundary', async () => {
  await repo.insertTransaction(workspace, entry(100));
  await expect(repo.insertTransaction(workspace, { ...entry(101), type: 'REPAYMENT' })).rejects.toBeInstanceOf(RepaymentExceedsBalanceError);
  await db.insert(transactions).values({ workspaceId: workspace, customerId: customer, type: 'CREDIT', amountPaise: BigInt(Number.MAX_SAFE_INTEGER - 100), idempotencyKey: randomUUID() });
  await expect(repo.insertTransaction(workspace, entry())).rejects.toBeInstanceOf(BalanceLimitExceededError);
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(2);
});
it('propagates primary key violations, rolls back, and releases the lock', async () => {
  const first = entry(); await repo.insertTransaction(workspace, first);
  const duplicate = { ...entry(), id: first.id };
  const error = await repo.insertTransaction(workspace, duplicate).catch(e => e);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(UniqueIdempotencyKeyError);
  expect((error as { cause?: { code?: string; constraint?: string } }).cause).toMatchObject({ code: '23505', constraint: 'transactions_pkey' });
  expect(await repo.findByIdempotencyKey(workspace, duplicate.idempotencyKey)).toBeNull();
  await repo.insertTransaction(workspace, entry());
  expect(await repo.listByCustomer(workspace, customer)).toHaveLength(2);
});
it('locks ownership before reading balance and inserting', async () => {
  queries.length = 0;
  await repo.insertTransaction(workspace, entry());
  // This guards SQL ordering against regressions; real concurrency needs the two-connection test above.
  const lock = queries.findIndex(q => q.includes('from "customers"') && q.includes('for update'));
  const balance = queries.findIndex(q => q.includes('sum('));
  const insert = queries.findIndex(q => q.includes('insert into "transactions"'));
  expect(lock).toBeGreaterThanOrEqual(0);
  expect(balance).toBeGreaterThan(lock);
  expect(insert).toBeGreaterThan(balance);
});
