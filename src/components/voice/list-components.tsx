import type { CustomerRow, TransactionRow } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { type UiStrings } from './strings';
import { formatPaise, formatTimestamp } from './view-helpers';

export function ListError({ strings, onRetry }: { strings: UiStrings; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-[#E5484D]/50 bg-[#101A33]/60 p-4">
      <p className="text-base text-[#FF9A9E]">{strings.listError}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-12 rounded-xl bg-[#B92D32] px-4 text-base font-semibold text-[#F3F0E8]"
      >
        {strings.retry}
      </button>
    </div>
  );
}

export function ListSkeleton({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-1">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex min-h-12 items-center justify-between gap-4 border-b border-[#F3F0E8]/10 pb-3"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-3/5 rounded bg-[#F3F0E8]/12 motion-safe:animate-pulse" />
            <div className="h-3 w-2/5 rounded bg-[#F3F0E8]/8 motion-safe:animate-pulse" />
          </div>
          <div className="h-5 w-16 shrink-0 rounded bg-[#F3F0E8]/12 motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function TransactionList({ rows, strings, language }: { rows: TransactionRow[]; strings: UiStrings; language: Language }) {
  return (
    <ul className="divide-y divide-[#F3F0E8]/10">
      {rows.map((transaction) => {
        const isCredit = transaction.type === 'CREDIT';
        const sign = isCredit ? '+' : '−';
        const kindLabel = isCredit ? strings.credit : strings.repayment;
        const formatted = formatPaise(transaction.amountPaise);
        return (
          <li
            key={transaction.id}
            aria-label={`${transaction.customerName} ${sign}${formatted} ${kindLabel}`}
            className="flex min-h-14 items-center justify-between gap-3 py-3"
          >
            <span className="min-w-0">
              <span className="block break-words text-lg font-medium text-[#F3F0E8]">{transaction.customerName}</span>
              <time dateTime={transaction.createdAt} className="block text-sm text-[#B8C2D8]">
                {formatTimestamp(transaction.createdAt, language)}
              </time>
            </span>
            <span
              className={`shrink-0 text-right text-lg font-semibold tabular-nums ${
                isCredit ? 'text-[#F3F0E8]' : 'text-[#4CC38A]'
              }`}
            >
              {sign}
              {formatted}
              <span className="sr-only"> {kindLabel}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function CustomerList({ rows, strings }: { rows: CustomerRow[]; strings: UiStrings }) {
  return (
    <ul className="divide-y divide-[#F3F0E8]/10">
      {rows.map((customer) => (
        <li key={customer.id} className="flex min-h-14 items-center justify-between gap-3 py-3">
          <span className="min-w-0 break-words text-lg font-medium text-[#F3F0E8]">
            {customer.name}
            {customer.alias && <span className="block text-sm font-normal text-[#B8C2D8]">({customer.alias})</span>}
          </span>
          <span
            className={`shrink-0 text-right text-lg font-semibold tabular-nums ${
              customer.balancePaise < 0 ? 'text-[#4CC38A]' : 'text-[#F3F0E8]'
            }`}
          >
            {customer.balancePaise < 0
              ? `${formatPaise(-customer.balancePaise)} ${strings.advance}`
              : formatPaise(customer.balancePaise)}
          </span>
        </li>
      ))}
    </ul>
  );
}
