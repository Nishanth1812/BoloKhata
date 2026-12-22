import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCustomers, fetchLedger, fetchTransactions } from '@/lib/api/ledger-api';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ledger-api', () => {
  it('returns parsed customer and transaction rows on 200', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/customers')) {
        return new Response(JSON.stringify({
          customers: [{ id: 'c1', name: 'Ramesh', alias: null, balancePaise: 45000 }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        transactions: [{ id: 't1', customerId: 'c1', customerName: 'Ramesh', type: 'CREDIT', amountPaise: 45000, createdAt: '2026-12-20T00:00:00.000Z' }],
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const ledger = await fetchLedger();
    expect(ledger.customers).toEqual({
      ok: true,
      rows: [{ id: 'c1', name: 'Ramesh', alias: null, balancePaise: 45000 }],
    });
    expect(ledger.transactions).toEqual({
      ok: true,
      rows: [{ id: 't1', customerId: 'c1', customerName: 'Ramesh', type: 'CREDIT', amountPaise: 45000, createdAt: '2026-12-20T00:00:00.000Z' }],
    });
  });

  it('treats 401 as an empty successful list before a workspace cookie exists', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 })));
    await expect(fetchCustomers()).resolves.toEqual({ ok: true, rows: [] });
    await expect(fetchTransactions()).resolves.toEqual({ ok: true, rows: [] });
  });

  it.each([403, 500, 503])('keeps HTTP %s as a failure', async (status) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status })));
    await expect(fetchCustomers()).resolves.toEqual({ ok: false });
    await expect(fetchTransactions()).resolves.toEqual({ ok: false });
  });

  it('keeps network errors and malformed payloads as failures', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    await expect(fetchCustomers()).resolves.toEqual({ ok: false });

    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ wrong: [] }), { status: 200 })));
    await expect(fetchTransactions()).resolves.toEqual({ ok: false });
  });
});
