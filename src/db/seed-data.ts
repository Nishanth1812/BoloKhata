import type { NewCustomer, NewTransaction } from "./schema";

// Synthetic fixtures for an isolated demo workspace.
export function buildSeedData({ workspaceId, now, newId }: { workspaceId: string; now: Date; newId: () => string }): { customers: NewCustomer[]; transactions: NewTransaction[] } {
  const entries = [
    { key: "ramesh", name: "Ramesh", alias: null, amount: BigInt(80000) },
    { key: "suresh", name: "Suresh", alias: null, amount: BigInt(120000) },
    { key: "anita-sharma", name: "Anita", alias: "Anita Sharma", amount: BigInt(50000) },
    { key: "anita-rao", name: "Anita", alias: "Anita Rao", amount: BigInt(60000) },
  ];
  const customers: NewCustomer[] = [];
  const transactions: NewTransaction[] = [];
  for (const entry of entries) {
    const id = newId();
    customers.push({ id, workspaceId, name: entry.name, alias: entry.alias, createdAt: now });
    transactions.push({ id: newId(), workspaceId, customerId: id, type: "CREDIT", amountPaise: entry.amount, idempotencyKey: `seed-${workspaceId}-${entry.key}-opening`, createdAt: now });
  }
  return { customers, transactions };
}
