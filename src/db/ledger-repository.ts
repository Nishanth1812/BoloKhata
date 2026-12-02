import { and, asc, eq, sql } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { customers, transactions } from './schema';
import { BalanceLimitExceededError, CustomerNotFoundError, RepaymentExceedsBalanceError, UniqueIdempotencyKeyError } from '../modules/ledger/service';
import { assertValidAmountPaise } from '../modules/ledger/money';
import type { LedgerRepository, LedgerTransaction } from '../modules/ledger/types';

function mapTransaction(row: typeof transactions.$inferSelect): LedgerTransaction {
  const amountPaise = Number(row.amountPaise);
  if (!Number.isSafeInteger(amountPaise)) throw new RangeError('Amount exceeds safe integer limit');
  const { id, customerId, type, idempotencyKey, createdAt } = row;
  return { id, customerId, type, idempotencyKey, createdAt, amountPaise };
}

// The database type intentionally accepts any Postgres driver and schema.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createLedgerRepository(db: PgDatabase<any, any, any>): LedgerRepository {
  return {
    async findByIdempotencyKey(workspaceId, key) {
      const rows = await db.select({ transaction: transactions }).from(transactions)
        .innerJoin(customers, eq(transactions.customerId, customers.id))
        .where(and(eq(customers.workspaceId, workspaceId), eq(transactions.idempotencyKey, key)));
      return rows[0] ? mapTransaction(rows[0].transaction) : null;
    },
    async listByCustomer(workspaceId, customerId) {
      const rows = await db.select({ transaction: transactions }).from(transactions)
        .innerJoin(customers, eq(transactions.customerId, customers.id))
        .where(and(eq(customers.workspaceId, workspaceId), eq(customers.id, customerId)))
        .orderBy(asc(transactions.createdAt), asc(transactions.id));
      return rows.map(row => mapTransaction(row.transaction));
    },
    async insertTransaction(workspaceId, entry) {
      assertValidAmountPaise(entry.amountPaise);
      try {
        await db.transaction(async tx => {
          const owner = await tx.select({ id: customers.id }).from(customers)
            .where(and(eq(customers.id, entry.customerId), eq(customers.workspaceId, workspaceId))).for('update');
          if (!owner.length) throw new CustomerNotFoundError();
          const [row] = await tx.select({ balance: sql<string>`coalesce(sum(case when ${transactions.type} = 'CREDIT' then ${transactions.amountPaise} else -${transactions.amountPaise} end), 0)::text` })
            .from(transactions).where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.customerId, entry.customerId)));
          const balance = BigInt(row.balance);
          const amount = BigInt(entry.amountPaise);
          if (entry.type === 'REPAYMENT' && amount > balance) throw new RepaymentExceedsBalanceError();
          if (entry.type === 'CREDIT' && balance + amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new BalanceLimitExceededError();
          await tx.insert(transactions).values({ ...entry, workspaceId, amountPaise: amount });
        });
      } catch (error) {
        const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
        if ((e?.code === '23505' && e.constraint === 'transactions_workspace_idempotency_key_unique') ||
            (e?.cause?.code === '23505' && e.cause.constraint === 'transactions_workspace_idempotency_key_unique')) throw new UniqueIdempotencyKeyError();
        throw error;
      }
    },
  };
}
