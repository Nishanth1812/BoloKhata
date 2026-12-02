import { and, asc, eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { customers, transactions, voiceSessions } from './schema';
import { createLedgerRepository } from './ledger-repository';
import { buildSeedData } from './seed-data';
import { getBalance, recordTransaction } from '../modules/ledger';
import type { Session } from '../modules/conversation';
import { parseStoredSession } from '../modules/voice/session-schema';
import type { CommitCreditInput, CommitCreditResult, CustomerRecord, TransactionRef, VoiceStore } from '../modules/voice/ports';

type Db = PgDatabase<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type VoiceStoreOptions = { now?: () => Date; newId?: () => string };

/** Drizzle implementation of the voice store port. Every query is filtered by workspace_id. */
export function createVoiceStore(db: Db, options: VoiceStoreOptions = {}): VoiceStore {
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? (() => crypto.randomUUID());
  const repo = createLedgerRepository(db);
  return {
    transaction: (work) => db.transaction(tx => work(createVoiceStore(tx, options))),

    async seedWorkspace(workspaceId) {
      const [existing] = await db.select({ id: customers.id }).from(customers).where(eq(customers.workspaceId, workspaceId)).limit(1);
      if (existing) return;
      const seed = buildSeedData({ workspaceId, now: now(), newId });
      await db.insert(customers).values(seed.customers);
      await db.insert(transactions).values(seed.transactions);
    },

    async insertSession(session: Session) {
      await db.insert(voiceSessions).values({
        id: session.id, workspaceId: session.workspaceId, state: session.state, language: session.language,
        pendingIntent: session.pending, session, version: session.version, expiresAt: new Date(session.expiresAt),
      });
    },

    async loadSession(workspaceId, sessionId) {
      const [row] = await db.select().from(voiceSessions)
        .where(and(eq(voiceSessions.id, sessionId), eq(voiceSessions.workspaceId, workspaceId))).limit(1);
      if (!row) return null;
      const session = parseStoredSession(row.session);
      return session && session.id === row.id && session.version === row.version ? session : null;
    },

    async compareAndSetSession(workspaceId, sessionId, expectedVersion, next) {
      const updated = await db.update(voiceSessions).set({
        state: next.state, language: next.language, pendingIntent: next.pending, session: next,
        version: next.version, expiresAt: new Date(next.expiresAt),
      }).where(and(eq(voiceSessions.id, sessionId), eq(voiceSessions.workspaceId, workspaceId),
        eq(voiceSessions.version, expectedVersion))).returning({ id: voiceSessions.id });
      return updated.length === 1;
    },

    async listCustomers(workspaceId): Promise<CustomerRecord[]> {
      return db.select({ id: customers.id, name: customers.name, alias: customers.alias }).from(customers)
        .where(eq(customers.workspaceId, workspaceId)).orderBy(asc(customers.name), asc(customers.id));
    },

    async customerBalance(workspaceId, customerId) {
      return (await getBalance(repo, workspaceId, customerId)).balancePaise;
    },

    async findTransactionByKey(workspaceId, idempotencyKey): Promise<TransactionRef | null> {
      const found = await repo.findByIdempotencyKey(workspaceId, idempotencyKey);
      return found ? { id: found.id, customerId: found.customerId } : null;
    },

    async commitCredit(input: CommitCreditInput): Promise<CommitCreditResult> {
      const { workspaceId, amountPaise, idempotencyKey } = input;
      const committed = await db.transaction(async tx => {
        const txRepo = createLedgerRepository(tx);
        const existing = await txRepo.findByIdempotencyKey(workspaceId, idempotencyKey);
        let customerId: string;
        let createdCustomer = false;
        if (input.customer.kind === 'existing') {
          customerId = input.customer.customerId;
        } else if (existing) {
          customerId = existing.customerId;
        } else {
          customerId = newId();
          await tx.insert(customers).values({ id: customerId, workspaceId, name: input.customer.name, alias: null, createdAt: now() });
          createdCustomer = true;
        }
        const result = await recordTransaction(txRepo, { workspaceId, customerId, type: 'CREDIT', amountPaise, idempotencyKey },
          { now, newId });
        // A replay after creating a customer would leave an orphan customer; roll everything back instead.
        if (createdCustomer && result.replayed) throw new Error('replayed credit after customer creation');
        return { customerId, replayed: result.replayed };
      });
      // Verify the committed row before reporting success.
      const verified = await repo.findByIdempotencyKey(workspaceId, idempotencyKey);
      if (!verified || verified.customerId !== committed.customerId || verified.amountPaise !== amountPaise) {
        throw new Error('commit not visible after transaction');
      }
      const { balancePaise } = await getBalance(repo, workspaceId, committed.customerId);
      return { transactionId: verified.id, customerId: committed.customerId, balancePaise, replayed: committed.replayed };
    },
  };
}
