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
  const result = await getJson('/api/customers');
  if (result.kind === 'unauthorized') return { ok: true, rows: [] };
  if (result.kind === 'error') return { ok: false };
  const parsed = customersSchema.safeParse(result.body);
  return parsed.success ? { ok: true, rows: parsed.data.customers } : { ok: false };
}

export async function fetchTransactions(limit = 100): Promise<LedgerResult<TransactionRow>> {
  const result = await getJson(`/api/transactions?limit=${limit}`);
  if (result.kind === 'unauthorized') return { ok: true, rows: [] };
  if (result.kind === 'error') return { ok: false };
  const parsed = transactionsSchema.safeParse(result.body);
  return parsed.success ? { ok: true, rows: parsed.data.transactions } : { ok: false };
}

/** Both lists load independently, so one failure does not blank the other view. */
export async function fetchLedger(): Promise<LedgerLists> {
  const [customers, transactions] = await Promise.all([fetchCustomers(), fetchTransactions()]);
  return { customers, transactions };
}

type JsonResult = { kind: 'ok'; body: unknown } | { kind: 'unauthorized' } | { kind: 'error' };

async function getJson(url: string): Promise<JsonResult> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', cache: 'no-store' });
  } catch {
    return { kind: 'error' };
  }
  if (response.status === 401) return { kind: 'unauthorized' };
  if (!response.ok) return { kind: 'error' };
  const body: unknown = await response.json().catch(() => null);
  return { kind: 'ok', body };
}
