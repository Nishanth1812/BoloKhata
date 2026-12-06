import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { customers, transactions } from './schema';

type Db = PgDatabase<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type CustomerSummary = { id: string; name: string; alias: string | null; balancePaise: number };
export type TransactionSummary = { id: string; customerId: string; customerName: string; type: 'CREDIT' | 'REPAYMENT';
  amountPaise: number; createdAt: string };

function safeNumber(value: string | number): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError('Balance outside safe integer range');
  return n;
}

/** Read-only, workspace-scoped listings. Balances are derived from persisted transactions. */
export function createLedgerQueries(db: Db) {
  return {
    async listCustomers(workspaceId: string): Promise<CustomerSummary[]> {
      const rows = await db.select({
        id: customers.id, name: customers.name, alias: customers.alias,
        balance: sql<string>`coalesce(sum(case when ${transactions.type} = 'CREDIT' then ${transactions.amountPaise} else -${transactions.amountPaise} end), 0)::text`,
      }).from(customers)
        .leftJoin(transactions, and(eq(transactions.customerId, customers.id), eq(transactions.workspaceId, customers.workspaceId)))
        .where(eq(customers.workspaceId, workspaceId))
        .groupBy(customers.id, customers.name, customers.alias)
        .orderBy(asc(customers.name), asc(customers.id));
      return rows.map(row => ({ id: row.id, name: row.name, alias: row.alias, balancePaise: safeNumber(row.balance) }));
    },

    async listTransactions(workspaceId: string, limit: number): Promise<TransactionSummary[]> {
      const rows = await db.select({ transaction: transactions, customerName: customers.name }).from(transactions)
        .innerJoin(customers, eq(transactions.customerId, customers.id))
        .where(and(eq(customers.workspaceId, workspaceId), eq(transactions.workspaceId, workspaceId)))
        .orderBy(desc(transactions.createdAt), desc(transactions.id))
        .limit(limit);
      return rows.map(({ transaction, customerName }) => ({
        id: transaction.id, customerId: transaction.customerId, customerName,
        type: transaction.type as 'CREDIT' | 'REPAYMENT', amountPaise: safeNumber(transaction.amountPaise.toString()),
        createdAt: transaction.createdAt.toISOString(),
      }));
    },
  };
}
