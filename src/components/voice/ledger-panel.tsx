'use client';

import type { LedgerLists } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { CustomerList, ListError, ListSkeleton, TransactionList } from './list-components';
import type { UiStrings } from './strings';
import { formatPaise } from './view-helpers';

/**
 * Persistent desktop right-hand ledger pane. Displays total outstanding, customers with balances,
 * and recent transactions without duplicating the mobile bottom sheet.
 */
export function LedgerPanel({
  lists,
  strings,
  language,
  onRetry,
  totalOutstandingPaise,
  owingCount,
}: {
  lists: LedgerLists | null;
  strings: UiStrings;
  language: Language;
  onRetry: () => void;
  totalOutstandingPaise: number | null;
  owingCount: number | null;
}) {
  const customers = lists?.customers.ok === true ? lists.customers.rows : undefined;

  return (
    <aside
      aria-label={strings.ledgerTitle}
      className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden bg-[#000000]"
    >
      <div className="shrink-0 border-b border-white/[0.09] px-8 pt-7 pb-6">
        <p className="text-sm text-[#A1A1AA]">{strings.totalOutstanding}</p>
        <div aria-busy={lists === null} className="mt-1.5 flex min-h-12 flex-wrap items-baseline justify-between gap-4">
          {lists === null ? (
            <div className="flex items-center">
              <span className="sr-only">{strings.loading}</span>
              <span aria-hidden="true" className="block h-10 w-44 rounded-lg bg-white/[0.08] motion-safe:animate-pulse" />
            </div>
          ) : totalOutstandingPaise !== null ? (
            <>
              <p className="text-5xl font-bold leading-none tracking-tight tabular-nums text-[#F5F5F4]">
                {formatPaise(totalOutstandingPaise)}
              </p>
              {owingCount !== null && (
                <p className="text-sm text-[#A1A1AA]">{strings.customersOwing(owingCount)}</p>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-12 rounded-xl border border-[#FF6B6E]/50 px-4 text-sm font-semibold text-[#FF6B6E] hover:bg-[#FF6B6E]/10"
            >
              {strings.retry}
            </button>
          )}
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-8 py-6">
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
          <section aria-labelledby="desktop-customers-heading" aria-busy={lists === null} className="min-w-0">
            <h2 id="desktop-customers-heading" className="mb-3 text-sm font-medium text-[#A1A1AA]">
              {strings.customersTitle}
            </h2>
            {lists === null ? (
              <ListSkeleton label={strings.loading} />
            ) : lists.customers.ok === false ? (
              <ListError strings={strings} onRetry={onRetry} />
            ) : lists.customers.rows.length === 0 ? (
              <p className="py-8 text-sm text-[#A1A1AA]">{strings.emptyCustomers}</p>
            ) : (
              <CustomerList rows={lists.customers.rows} strings={strings} language={language} />
            )}
          </section>

          <section aria-labelledby="desktop-transactions-heading" aria-busy={lists === null} className="min-w-0">
            <h2 id="desktop-transactions-heading" className="mb-3 text-sm font-medium text-[#A1A1AA]">
              {strings.recentTransactions}
            </h2>
            {lists === null ? (
              <ListSkeleton label={strings.loading} />
            ) : lists.transactions.ok === false ? (
              <ListError strings={strings} onRetry={onRetry} />
            ) : lists.transactions.rows.length === 0 ? (
              <p className="py-8 text-sm text-[#A1A1AA]">{strings.emptyTransactions}</p>
            ) : (
              <TransactionList
                rows={lists.transactions.rows}
                customers={customers}
                strings={strings}
                language={language}
              />
            )}
          </section>
        </div>
      </div>
    </aside>
  );
}
