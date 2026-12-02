import type { LedgerTransaction } from './types';

export function calculateBalance(transactions: readonly LedgerTransaction[]): number {
  return transactions.reduce((balance, transaction) => {
    if (!Number.isSafeInteger(transaction.amountPaise)) throw new RangeError('Unsafe transaction amount');
    const next = balance + (transaction.type === 'CREDIT' ? transaction.amountPaise : -transaction.amountPaise);
    if (!Number.isSafeInteger(next)) throw new RangeError('Balance overflow');
    return next;
  }, 0);
}
