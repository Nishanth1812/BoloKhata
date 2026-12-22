import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customers, transactions } from '../../src/db/schema';
import { openHarness, resetContainer, Visitor, type Harness, type Script } from './harness';

const script: Script = {
  'Ramesh ko 450 rupaye udhaar diya': { intent: 'record_credit', customer_name: 'Ramesh', amount_paise: 45000, language: 'hi-IN' },
  'haan': { intent: 'confirm_transaction', language: 'hi-IN' },
  'Nahi, 350 rupaye the': { intent: 'correct_transaction', amount_paise: 35000, language: 'hi-IN' },
  'rehne do': { intent: 'cancel_transaction', language: 'hi-IN' },
  'Mohan ko 100 rupaye diye': { intent: 'record_credit', customer_name: 'Mohan', amount_paise: 10000, language: 'hi-IN' },
  'Suresh ki nalugu vandalu udhaar': { intent: 'record_credit', customer_name: 'Suresh', amount_paise: 40000, language: 'te-IN' },
  'avunu': { intent: 'confirm_transaction', language: 'te-IN' },
  'Suresh gave 200 rupees credit': { intent: 'record_credit', customer_name: 'Suresh', amount_paise: 20000, language: 'en-IN' },
  'yes': { intent: 'confirm_transaction', language: 'en-IN' },
  'Anita ko 200 rupaye udhaar diya': { intent: 'record_credit', customer_name: 'Anita', amount_paise: 20000, language: 'hi-IN' },
  'Anita Rao': { intent: 'provide_missing_information', customer_name: 'Anita Rao', language: 'en-IN' },
  'Anita Gupta': { intent: 'provide_missing_information', customer_name: 'Anita Gupta', language: 'en-IN' },
  'Ramesh ka balance kya hai': { intent: 'get_balance', customer_name: 'Ramesh', language: 'hi-IN' },
  '!!!': { intent: 'record_credit', customer_name: '!!!', amount_paise: 5000, language: 'hi-IN' },
};

let h: Harness;
beforeAll(async () => { h = await openHarness(script); });
afterAll(async () => { resetContainer(); await h.close(); });

/** Workspace id is the signed cookie's payload, so tests can query rows directly. */
const workspaceOf = (v: Visitor) => v.cookie!.split('=')[1].split('.')[0];
async function ledgerRows(workspaceId: string) {
  return h.db.select().from(transactions).where(eq(transactions.workspaceId, workspaceId));
}
const newRows = <T extends { id: string }>(all: T[], before: { id: string }[]) => all.filter(r => !before.some(b => b.id === r.id));
async function customerRows(workspaceId: string) {
  return h.db.select().from(customers).where(eq(customers.workspaceId, workspaceId));
}
async function balanceOf(v: Visitor, name: string, alias?: string | null) {
  const list = (await v.customers()).body.customers as { name: string; alias: string | null; balancePaise: number; id: string }[];
  return list.find(c => c.name === name && (alias === undefined || c.alias === alias))!;
}

describe('happy path credit', () => {
  it.each([
    ['hi-IN', 'Ramesh ko 450 rupaye udhaar diya', 'haan', 'Ramesh', 45000, 125000, 'readback', 'committed'],
    ['te-IN', 'Suresh ki nalugu vandalu udhaar', 'avunu', 'Suresh', 40000, 160000, 'readback', 'committed'],
    ['en-IN', 'Suresh gave 200 rupees credit', 'yes', 'Suresh', 20000, 140000, 'readback', 'committed'],
  ] as const)('commits one CREDIT row in %s and derives the balance', async (language, credit, approval, name, amount, balanceAfter, readbackKey, doneKey) => {
    const v = new Visitor();
    const started = await v.start(language);
    expect(started.status).toBe(201);
    expect(started.body).toMatchObject({ state: 'Listening', language, listenAfterSpeak: true, committedTransactionId: null, audio: null, draft: null });
    const workspaceId = workspaceOf(v);
    const before = await ledgerRows(workspaceId);

    const asked = await v.turn(started.body.sessionId, started.body.version, credit);
    expect(asked.status).toBe(200);
    expect(asked.body).toMatchObject({
      state: 'AwaitingConfirmation',
      reply: { key: readbackKey },
      listenAfterSpeak: true,
      committedTransactionId: null,
      draft: { customerName: name, amountPaise: amount, priorBalancePaise: balanceAfter - amount, isNewCustomer: false },
    });
    expect(Object.keys(asked.body.draft).sort()).toEqual(['amountPaise', 'customerName', 'isNewCustomer', 'priorBalancePaise']);
    expect(await ledgerRows(workspaceId)).toHaveLength(before.length);

    const done = await v.turn(sessionOf(started), asked.body.version, approval);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ state: 'Completed', reply: { key: doneKey }, listenAfterSpeak: false, audio: null, draft: null });
    expect(done.body.balance).toEqual({ customerName: name, amountPaise: balanceAfter });

    const after = await ledgerRows(workspaceId);
    const added = after.filter(row => !before.some(b => b.id === row.id));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ id: done.body.committedTransactionId, type: 'CREDIT', amountPaise: BigInt(amount) });
    const customer = (await customerRows(workspaceId)).find(c => c.id === added[0].customerId)!;
    expect(customer.name).toBe(name);
    expect((await balanceOf(v, name)).balancePaise).toBe(balanceAfter);
  }, 30000);
});

const sessionOf = (started: { body: { sessionId: string } }) => started.body.sessionId;

describe('customer resolution and new customers', () => {
  it('creates a new customer and commits in the same transaction', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const asked = await v.turn(sessionOf(started), started.body.version, 'Mohan ko 100 rupaye diye');
    expect(asked.body).toMatchObject({ state: 'Clarification', reply: { key: 'ask_create_customer' }, draft: null });
    expect((await customerRows(workspaceId)).some(c => c.name === 'Mohan')).toBe(false);

    const readback = await v.turn(sessionOf(started), asked.body.version, 'haan');
    expect(readback.body).toMatchObject({
      state: 'AwaitingConfirmation',
      reply: { key: 'readback' },
      draft: { customerName: 'Mohan', amountPaise: 10000, priorBalancePaise: null, isNewCustomer: true },
    });
    h.clock.now += 60_000;
    expect((await customerRows(workspaceId)).some(c => c.name === 'Mohan')).toBe(false);

    const done = await v.turn(sessionOf(started), readback.body.version, 'haan');
    expect(done.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
    const created = (await customerRows(workspaceId)).filter(c => c.name === 'Mohan');
    expect(created).toHaveLength(1);
    expect((await v.transactions()).body.transactions[0]).toMatchObject({ customerName: 'Mohan', amountPaise: 10000, type: 'CREDIT' });
    expect((await balanceOf(v, 'Mohan')).balancePaise).toBe(10000);
  });

  it('asks for an alias on an ambiguous name and never guesses', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const rowsBefore = (await ledgerRows(workspaceId)).length;

    const ambiguous = await v.turn(sessionOf(started), started.body.version, 'Anita ko 200 rupaye udhaar diya');
    expect(ambiguous.body).toMatchObject({ state: 'Clarification', reply: { key: 'ask_alias' } });
    expect(ambiguous.body.reply.text).toContain('Anita Sharma');
    expect(ambiguous.body.reply.text).toContain('Anita Rao');

    const unknownAlias = await v.turn(sessionOf(started), ambiguous.body.version, 'Anita Gupta');
    expect(unknownAlias.body).toMatchObject({ state: 'Clarification', reply: { key: 'ask_alias' } });
    expect((await ledgerRows(workspaceId)).length).toBe(rowsBefore);

    const beforeCommit = await ledgerRows(workspaceId);
    const chosen = await v.turn(sessionOf(started), unknownAlias.body.version, 'Anita Rao');
    expect(chosen.body).toMatchObject({ state: 'AwaitingConfirmation', reply: { key: 'readback' } });
    const done = await v.turn(sessionOf(started), chosen.body.version, 'yes');
    expect(done.body).toMatchObject({ state: 'Completed', reply: { key: 'committed' } });
    const rows = newRows(await ledgerRows(workspaceId), beforeCommit);
    const rao = (await customerRows(workspaceId)).find(c => c.alias === 'Anita Rao')!;
    expect(rows).toHaveLength(1);
    expect(rows[0].customerId).toBe(rao.id);
    expect((await balanceOf(v, 'Anita', 'Anita Rao')).balancePaise).toBe(60000 + 20000);
    expect((await balanceOf(v, 'Anita', 'Anita Sharma')).balancePaise).toBe(50000);
  });
});

describe('confirm, correct and cancel', () => {
  it('applies a correction before writing exactly the corrected amount', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const rowsBefore = (await ledgerRows(workspaceId)).length;
    const asked = await v.turn(sessionOf(started), started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
    const corrected = await v.turn(sessionOf(started), asked.body.version, 'Nahi, 350 rupaye the');
    expect(corrected.body).toMatchObject({
      state: 'AwaitingConfirmation',
      reply: { key: 'readback_after_correction' },
      draft: { customerName: 'Ramesh', amountPaise: 35000, priorBalancePaise: 80000, isNewCustomer: false },
    });
    expect((await ledgerRows(workspaceId)).length).toBe(rowsBefore);
    const beforeCommit = await ledgerRows(workspaceId);
    const done = await v.turn(sessionOf(started), corrected.body.version, 'haan');
    expect(done.body).toMatchObject({ state: 'Completed' });
    const rows = newRows(await ledgerRows(workspaceId), beforeCommit);
    expect(rows.map(r => r.amountPaise)).toEqual([BigInt(35000)]);
  });

  it('cancels a draft without writing and closes the session', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const rowsBefore = (await ledgerRows(workspaceId)).length;
    const asked = await v.turn(sessionOf(started), started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
    const cancelled = await v.turn(sessionOf(started), asked.body.version, 'rehne do');
    expect(cancelled.body).toMatchObject({ state: 'Cancelled', reply: { key: 'cancelled' }, committedTransactionId: null, draft: null });
    expect((await ledgerRows(workspaceId)).length).toBe(rowsBefore);
    const late = await v.turn(sessionOf(started), cancelled.body.version, 'haan');
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('session_closed');
    expect((await ledgerRows(workspaceId)).length).toBe(rowsBefore);
  });

  it('treats a repeated confirmation of a completed credit as no second write', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const workspaceId = workspaceOf(v);
    const asked = await v.turn(sessionOf(started), started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
    const done = await v.turn(sessionOf(started), asked.body.version, 'haan');
    const replay = await v.turn(sessionOf(started), asked.body.version, 'haan');
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('version_conflict');
    expect(replay.body.session).toMatchObject({ state: 'Completed', committedTransactionId: done.body.committedTransactionId });
    const again = await v.turn(sessionOf(started), done.body.version, 'haan');
    expect(again.body.error?.code).toBe('session_closed');
    expect((await ledgerRows(workspaceId)).filter(r => r.amountPaise === BigInt(45000))).toHaveLength(1);
  });

  it('answers a balance inquiry from persisted rows', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const answer = await v.turn(sessionOf(started), started.body.version, 'Ramesh ka balance kya hai');
    expect(answer.body).toMatchObject({ state: 'Completed', reply: { key: 'balance' }, balance: { customerName: 'Ramesh', amountPaise: 80000 } });
  });

  it('refuses a session start that reuses a workspace without re-seeding', async () => {
    const v = new Visitor();
    await v.start('hi-IN');
    const again = await v.start('en-IN');
    expect(again.headers.get('set-cookie')).toBeNull();
    expect((await v.customers()).body.customers).toHaveLength(4);
  });
});

describe('listings', () => {
  it('lists seeded customers with derived balances and bounded newest-first transactions', async () => {
    const v = new Visitor();
    const started = await v.start('hi-IN');
    const seeded = (await v.customers()).body.customers as { name: string; alias: string | null; balancePaise: number }[];
    const summary = seeded.map(c => `${c.name}|${c.alias}|${c.balancePaise}`).sort();
    expect(summary).toEqual(['Anita|Anita Rao|60000', 'Anita|Anita Sharma|50000', 'Ramesh|null|80000', 'Suresh|null|120000']);
    h.clock.now += 60_000;
    const asked = await v.turn(sessionOf(started), started.body.version, 'Ramesh ko 450 rupaye udhaar diya');
    await v.turn(sessionOf(started), asked.body.version, 'haan');
    const listed = await v.transactions('?limit=2');
    expect(listed.status).toBe(200);
    expect(listed.body.transactions).toHaveLength(2);
    expect(listed.body.transactions[0]).toMatchObject({ customerName: 'Ramesh', amountPaise: 45000, type: 'CREDIT' });
    expect(new Date(listed.body.transactions[0].createdAt).getTime()).toBeGreaterThanOrEqual(new Date(listed.body.transactions[1].createdAt).getTime());
    expect((await v.transactions()).body.transactions.length).toBeLessThanOrEqual(50);
  });

  it('rejects an unbounded or unknown transaction query', async () => {
    const v = new Visitor();
    await v.start('hi-IN');
    for (const query of ['?limit=0', '?limit=101', '?limit=abc', '?from=2020', '?limit=-1']) {
      expect((await v.transactions(query)).status).toBe(400);
    }
    expect((await v.customers({ query: '?x=1' })).status).toBe(400);
  });
});
