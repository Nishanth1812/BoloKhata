export type TransactionType = 'CREDIT' | 'REPAYMENT';
export interface LedgerTransaction {
  id: string;
  customerId: string;
  type: TransactionType;
  amountPaise: number;
  idempotencyKey: string;
  createdAt: Date;
}
export interface LedgerRepository {
  findByIdempotencyKey(workspaceId: string, key: string): Promise<LedgerTransaction | null>;
  listByCustomer(workspaceId: string, customerId: string): Promise<LedgerTransaction[]>;
  insertTransaction(workspaceId: string, tx: LedgerTransaction): Promise<void>;
}
