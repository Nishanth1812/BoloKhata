import { z } from 'zod';

/** Read-only ledger lists for the screen. Balances arrive derived from the server; amounts stay integer paise. */
export const customerRowSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  alias: z.string().nullable(),
  balancePaise: z.number().int(),
});

export const transactionRowSchema = z.object({
  id: z.string().min(1),
  customerId: z.string().min(1),
  customerName: z.string(),
  type: z.enum(['CREDIT', 'REPAYMENT']),
  amountPaise: z.number().int().positive(),
  createdAt: z.string().min(1),
});

export type CustomerRow = z.infer<typeof customerRowSchema>;
export type TransactionRow = z.infer<typeof transactionRowSchema>;

export type LedgerResult<T> = { ok: true; rows: T[] } | { ok: false };

export type LedgerLists = {
  customers: LedgerResult<CustomerRow>;
  transactions: LedgerResult<TransactionRow>;
};

const customersSchema = z.object({ customers: z.array(customerRowSchema) });
const transactionsSchema = z.object({ transactions: z.array(transactionRowSchema) });

export async function fetchCustomers(): Promise<LedgerResult<CustomerRow>> {
  const body = await getJson('/api/customers');
  const parsed = customersSchema.safeParse(body);
  return parsed.success ? { ok: true, rows: parsed.data.customers } : { ok: false };
}

export async function fetchTransactions(limit = 100): Promise<LedgerResult<TransactionRow>> {
  const body = await getJson(`/api/transactions?limit=${limit}`);
  const parsed = transactionsSchema.safeParse(body);
  return parsed.success ? { ok: true, rows: parsed.data.transactions } : { ok: false };
}

/** Both lists load independently, so one failure does not blank the other view. */
export async function fetchLedger(): Promise<LedgerLists> {
  const [customers, transactions] = await Promise.all([fetchCustomers(), fetchTransactions()]);
  return { customers, transactions };
}

async function getJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', cache: 'no-store' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  return response.json().catch(() => null);
}
