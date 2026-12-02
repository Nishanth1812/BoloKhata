import { describe, it, expect } from 'vitest';
import { assertValidAmountPaise, formatRupees, MAX_AMOUNT_PAISE, calculateBalance, getBalance, recordTransaction, UniqueIdempotencyKeyError, IdempotencyKeyConflictError, RepaymentExceedsBalanceError, BalanceLimitExceededError, CustomerNotFoundError, type LedgerRepository, type LedgerTransaction } from '../../../src/modules/ledger';

const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const customer = '33333333-3333-4333-8333-333333333333';
class Fake implements LedgerRepository {
  rows: { workspace: string; tx: LedgerTransaction }[] = [];
  customers = new Map([[a, new Set([customer])], [b, new Set([customer])]]);
  async findByIdempotencyKey(workspace: string, key: string) { return this.rows.find(r => r.workspace === workspace && r.tx.idempotencyKey === key)?.tx ?? null; }
  async listByCustomer(workspace: string, id: string) { return this.rows.filter(r => r.workspace === workspace && r.tx.customerId === id).map(r => r.tx); }
  async insertTransaction(workspace: string, tx: LedgerTransaction) { if (!this.customers.get(workspace)?.has(tx.customerId)) throw new CustomerNotFoundError(); if (await this.findByIdempotencyKey(workspace, tx.idempotencyKey)) throw new UniqueIdempotencyKeyError(); this.rows.push({ workspace, tx }); }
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
  it.each([false, true])('handles competing insert (conflict: %s)', async conflict => {
    class Race extends Fake {
      async insertTransaction(w: string, tx: LedgerTransaction) {
        await super.insertTransaction(w, { ...tx, amountPaise: conflict ? 101 : 100 });
        throw new UniqueIdempotencyKeyError();
      }
    }
    const repo = new Race();
    const result = recordTransaction(repo, input(100, 'race'));
    if (conflict) await expect(result).rejects.toBeInstanceOf(IdempotencyKeyConflictError);
    else expect((await result).replayed).toBe(true);
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].tx.amountPaise).toBe(conflict ? 101 : 100);
  });
  it('rechecks a repayment key after a competing repayment lowers the balance', async () => {
    class Race extends Fake {
      injected = false;
      async listByCustomer(w: string, id: string) {
        if (!this.injected) {
          this.injected = true;
          await super.insertTransaction(w, { id: 'winner', customerId: customer, type: 'REPAYMENT', amountPaise: 100, idempotencyKey: 'pay', createdAt: new Date() });
        }
        return super.listByCustomer(w, id);
      }
    }
    const repo = new Race();
    await repo.insertTransaction(a, { id: 'seed', customerId: customer, type: 'CREDIT', amountPaise: 100, idempotencyKey: 'seed', createdAt: new Date() });
    const result = await recordTransaction(repo, input(100, 'pay', a, 'REPAYMENT'));
    expect(result.replayed).toBe(true); expect(result.transaction.id).toBe('winner'); expect(repo.rows).toHaveLength(2);
  });
  it('reports a generic conflict for a globally unique key in another workspace', async () => {
    class GlobalKeys extends Fake {
      async insertTransaction(w: string, tx: LedgerTransaction) {
        if (this.rows.some(r => r.tx.idempotencyKey === tx.idempotencyKey)) throw new UniqueIdempotencyKeyError();
        await super.insertTransaction(w, tx);
      }
    }
    const repo = new GlobalKeys(); await recordTransaction(repo, input(100, 'key', b));
    await expect(recordTransaction(repo, input(100, 'key', a))).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
    expect(repo.rows).toHaveLength(1);
  });
  it('rejects overflow before inserting', async () => {
    const repo = new Fake();
    await repo.insertTransaction(a, { id: 'seed', customerId: customer, type: 'CREDIT', amountPaise: Number.MAX_SAFE_INTEGER, idempotencyKey: 'seed', createdAt: new Date() });
    await expect(recordTransaction(repo, input(1, 'overflow'))).rejects.toBeInstanceOf(BalanceLimitExceededError);
    expect(repo.rows).toHaveLength(1);
  });
  it('rejects a customer belonging to another workspace', async () => {
    const repo = new Fake(); repo.customers.get(a)!.delete(customer);
    await expect(recordTransaction(repo, input(100, 'key'))).rejects.toBeInstanceOf(CustomerNotFoundError);
    expect(repo.rows).toHaveLength(0);
  });
  it.each([1.1, NaN, Infinity, '100', null, 0, -1, MAX_AMOUNT_PAISE + 1])('rejects invalid input amount %s through the service', async amountPaise => {
    const repo = new Fake(); await expect(recordTransaction(repo, { ...input(100, 'key'), amountPaise })).rejects.toThrow(); expect(repo.rows).toHaveLength(0);
  });
  it.each([{ customerId: undefined }, { workspaceId: 'bad' }, { customerId: 'bad' }, { extra: true }, { idempotencyKey: undefined }])('rejects invalid input fields %o', async overrides => {
    const repo = new Fake(); await expect(recordTransaction(repo, { ...input(100, 'key'), ...overrides })).rejects.toThrow(); expect(repo.rows).toHaveLength(0);
  });
  it('isolates workspaces and keys', async () => { const repo = new Fake(); await recordTransaction(repo, input(100, 'key')); expect((await getBalance(repo, b, customer)).balancePaise).toBe(0); await recordTransaction(repo, input(200, 'key', b)); expect((await getBalance(repo, a, customer)).balancePaise).toBe(100); expect((await getBalance(repo, b, customer)).balancePaise).toBe(200); });
  it('rejects invalid UUIDs and unknown fields', async () => { const repo = new Fake(); await expect(recordTransaction(repo, { ...input(100, 'key'), workspaceId: 'bad' })).rejects.toThrow(); await expect(recordTransaction(repo, { ...input(100, 'key'), extra: true })).rejects.toThrow(); expect(repo.rows).toHaveLength(0); });
  it('calculates safe integer balances and rejects overflow', () => { const tx = { id: 'x', customerId: customer, type: 'CREDIT' as const, amountPaise: Number.MAX_SAFE_INTEGER - 1, idempotencyKey: 'x', createdAt: new Date() }; expect(calculateBalance([tx, { ...tx, amountPaise: 1 }])).toBe(Number.MAX_SAFE_INTEGER); expect(() => calculateBalance([tx, { ...tx, amountPaise: 2 }])).toThrow(); });
});
