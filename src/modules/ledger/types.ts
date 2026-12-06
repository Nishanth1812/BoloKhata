export type TransactionType = 'CREDIT' | 'REPAYMENT';
export interface LedgerTransaction {
  id: string;
  customerId: string;
  type: TransactionType;
  amountPaise: number;
  idempotencyKey: string;
  createdAt: Date;
}
/** All reads must be scoped to workspaceId. Repayments must not be exposed until
 * the real implementation atomically checks the balance and inserts, using a
 * per-customer lock or a serializable transaction with retry. */
export interface LedgerRepository {
  findByIdempotencyKey(workspaceId: string, key: string): Promise<LedgerTransaction | null>;
  listByCustomer(workspaceId: string, customerId: string): Promise<LedgerTransaction[]>;
  /** Atomically verify customer ownership in workspaceId, throwing
   * CustomerNotFoundError if the customer does not belong to that workspace. */
  insertTransaction(workspaceId: string, tx: LedgerTransaction): Promise<void>;
}
