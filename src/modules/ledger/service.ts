import { calculateBalance } from './balance';
import { recordTransactionInputSchema } from './schemas';
import type { LedgerRepository, LedgerTransaction } from './types';

export class UniqueIdempotencyKeyError extends Error {
  readonly code = 'UNIQUE_IDEMPOTENCY_KEY';
  constructor() { super('Idempotency key already exists'); this.name = 'UniqueIdempotencyKeyError'; }
}
export class IdempotencyKeyConflictError extends Error {
  readonly code = 'IDEMPOTENCY_KEY_CONFLICT';
  constructor() { super('Idempotency key belongs to a different transaction'); this.name = 'IdempotencyKeyConflictError'; }
}
export class RepaymentExceedsBalanceError extends Error {
  readonly code = 'REPAYMENT_EXCEEDS_BALANCE';
  constructor() { super('Repayment exceeds outstanding balance'); this.name = 'RepaymentExceedsBalanceError'; }
}
export class BalanceLimitExceededError extends Error {
  readonly code = 'BALANCE_LIMIT_EXCEEDED';
  constructor() { super('Balance exceeds safe integer limit'); this.name = 'BalanceLimitExceededError'; }
}
export class CustomerNotFoundError extends Error {
  readonly code = 'CUSTOMER_NOT_FOUND';
  constructor() { super('Customer not found'); this.name = 'CustomerNotFoundError'; }
}

export async function getBalance(repo: LedgerRepository, workspaceId: string, customerId: string) {
  return { balancePaise: calculateBalance(await repo.listByCustomer(workspaceId, customerId)) };
}

export async function recordTransaction(repo: LedgerRepository, rawInput: unknown, deps: { now?: () => Date; newId?: () => string } = {}) {
  const input = recordTransactionInputSchema.parse(rawInput);
  const replay = async (transaction: LedgerTransaction) => {
    if (transaction.customerId !== input.customerId || transaction.type !== input.type || transaction.amountPaise !== input.amountPaise) throw new IdempotencyKeyConflictError();
    const { balancePaise } = await getBalance(repo, input.workspaceId, input.customerId);
    return { transaction, replayed: true, balanceAfterPaise: balancePaise };
  };
  const existing = await repo.findByIdempotencyKey(input.workspaceId, input.idempotencyKey);
  if (existing) return replay(existing);
  const { balancePaise } = await getBalance(repo, input.workspaceId, input.customerId);
  if (input.type === 'REPAYMENT' && input.amountPaise > balancePaise) {
    const winner = await repo.findByIdempotencyKey(input.workspaceId, input.idempotencyKey);
    if (winner) return replay(winner);
    throw new RepaymentExceedsBalanceError();
  }
  if (input.type === 'CREDIT' && !Number.isSafeInteger(balancePaise + input.amountPaise)) throw new BalanceLimitExceededError();
  const transaction: LedgerTransaction = { id: (deps.newId ?? (() => crypto.randomUUID()))(), customerId: input.customerId, type: input.type, amountPaise: input.amountPaise, idempotencyKey: input.idempotencyKey, createdAt: (deps.now ?? (() => new Date()))() };
  try {
    await repo.insertTransaction(input.workspaceId, transaction);
  } catch (error) {
    if (!(error instanceof UniqueIdempotencyKeyError)) throw error;
    const winner = await repo.findByIdempotencyKey(input.workspaceId, input.idempotencyKey);
    if (!winner) throw new IdempotencyKeyConflictError();
    return replay(winner);
  }
  return { transaction, replayed: false, balanceAfterPaise: (await getBalance(repo, input.workspaceId, input.customerId)).balancePaise };
}
