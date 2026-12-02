import { describe, it, expect } from 'vitest';
import { assertValidAmountPaise, formatRupees, MAX_AMOUNT_PAISE, calculateBalance, getBalance, recordTransaction, UniqueIdempotencyKeyError, IdempotencyKeyConflictError, RepaymentExceedsBalanceError, type LedgerRepository, type LedgerTransaction } from '../../../src/modules/ledger';

const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const customer = '33333333-3333-4333-8333-333333333333';
class Fake implements LedgerRepository {
  rows: { workspace: string; tx: LedgerTransaction }[] = [];
  async findByIdempotencyKey(workspace: string, key: string) { return this.rows.find(r => r.workspace === workspace && r.tx.idempotencyKey === key)?.tx ?? null; }
  async listByCustomer(workspace: string, id: string) { return this.rows.filter(r => r.workspace === workspace && r.tx.customerId === id).map(r => r.tx); }
  async insertTransaction(workspace: string, tx: LedgerTransaction) { if (await this.findByIdempotencyKey(workspace, tx.idempotencyKey)) throw new UniqueIdempotencyKeyError(); this.rows.push({ workspace, tx }); }
}
const input = (amountPaise: number, idempotencyKey: string, workspaceId = a, type: 'CREDIT' | 'REPAYMENT' = 'CREDIT') => ({ workspaceId, customerId: customer, type, amountPaise, idempotencyKey });

describe('money', () => {
  it.each([0, -1, 1.1, NaN, Infinity, MAX_AMOUNT_PAISE + 1, Number.MAX_SAFE_INTEGER + 1])('rejects invalid amount %s', n => expect(() => assertValidAmountPaise(n)).toThrow());
  it('accepts the bounds', () => { expect(() => assertValidAmountPaise(1)).not.toThrow(); expect(() => assertValidAmountPaise(MAX_AMOUNT_PAISE)).not.toThrow(); });
  it.each([[125000, '₹1,250'], [80050, '₹800.50'], [0, '₹0'], [123456700, '₹12,34,567'], [-101, '-₹1.01']])('formats %s', (n, expected) => expect(formatRupees(n)).toBe(expected));
});
describe('ledger', () => {
  it.each([[45000, 125000], [35000, 115000]])('adds credit to opening balance', async (amount, balance) => { const repo = new Fake(); await recordTransaction(repo, input(80000, 'seed')); expect((await recordTransaction(repo, input(amount, 'credit'))).balanceAfterPaise).toBe(balance); });
  it('reduces balance and rejects overpayment without inserting', async () => { const repo = new Fake(); await recordTransaction(repo, input(80000, 'seed')); expect((await recordTransaction(repo, input(35000, 'pay', a, 'REPAYMENT'))).balanceAfterPaise).toBe(45000); await expect(recordTransaction(repo, input(45001, 'over', a, 'REPAYMENT'))).rejects.toBeInstanceOf(RepaymentExceedsBalanceError); expect(repo.rows).toHaveLength(2); });
  it('replays identical keys and rejects conflicting keys', async () => { const repo = new Fake(); await recordTransaction(repo, input(100, 'key')); expect((await recordTransaction(repo, input(100, 'key'))).replayed).toBe(true); await expect(recordTransaction(repo, input(101, 'key'))).rejects.toBeInstanceOf(IdempotencyKeyConflictError); expect(repo.rows).toHaveLength(1); });
  it('handles a concurrent insert', async () => { class Race extends Fake { async insertTransaction(w: string, tx: LedgerTransaction) { await super.insertTransaction(w, tx); throw new UniqueIdempotencyKeyError(); } } const repo = new Race(); expect((await recordTransaction(repo, input(100, 'race'))).replayed).toBe(true); expect(repo.rows).toHaveLength(1); });
  it('isolates workspaces and keys', async () => { const repo = new Fake(); await recordTransaction(repo, input(100, 'key')); expect((await getBalance(repo, b, customer)).balancePaise).toBe(0); await recordTransaction(repo, input(200, 'key', b)); expect((await getBalance(repo, a, customer)).balancePaise).toBe(100); expect((await getBalance(repo, b, customer)).balancePaise).toBe(200); });
  it('rejects invalid UUIDs and unknown fields', async () => { const repo = new Fake(); await expect(recordTransaction(repo, { ...input(100, 'key'), workspaceId: 'bad' })).rejects.toThrow(); await expect(recordTransaction(repo, { ...input(100, 'key'), extra: true })).rejects.toThrow(); expect(repo.rows).toHaveLength(0); });
  it('calculates safe integer balances and rejects overflow', () => { const tx = { id: 'x', customerId: customer, type: 'CREDIT' as const, amountPaise: Number.MAX_SAFE_INTEGER - 1, idempotencyKey: 'x', createdAt: new Date() }; expect(calculateBalance([tx, { ...tx, amountPaise: 1 }])).toBe(Number.MAX_SAFE_INTEGER); expect(() => calculateBalance([tx, { ...tx, amountPaise: 2 }])).toThrow(); });
});
