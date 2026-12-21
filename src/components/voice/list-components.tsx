import type { CustomerRow, TransactionRow } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { type UiStrings } from './strings';
import { buildCustomerAliasMap, formatPaise, formatSignedBalance, formatTimestamp, getInitials } from './view-helpers';

export function ListError({ strings, onRetry }: { strings: UiStrings; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-[#FF6B6E]/35 bg-[#0D0D0F] p-4">
      <p className="text-sm text-[#FF6B6E]">{strings.listError}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-12 rounded-xl bg-[#FF6B6E] px-4 text-sm font-semibold text-[#000000] hover:opacity-90"
      >
        {strings.retry}
      </button>
    </div>
  );
}

export function ListSkeleton({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="divide-y divide-white/[0.09]">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex min-h-14 items-center gap-3 py-3"
        >
          <div className="h-9 w-9 shrink-0 rounded-full bg-white/[0.08] motion-safe:animate-pulse" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-3/5 rounded bg-white/[0.1] motion-safe:animate-pulse" />
            <div className="h-3 w-2/5 rounded bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
          <div className="h-4 w-16 shrink-0 rounded bg-white/[0.1] motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function InitialsAvatar({ name, language }: { name: string; language: Language }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.09] bg-[#161619] text-xs font-semibold text-[#F5F5F4]"
    >
      {getInitials(name, language)}
    </span>
  );
}

export function TransactionList({
  rows,
  customers,
  strings,
  language,
  compact = false,
}: {
  rows: TransactionRow[];
  customers?: CustomerRow[];
  strings: UiStrings;
  language: Language;
  compact?: boolean;
}) {
  const aliasMap = buildCustomerAliasMap(customers);

  return (
    <ul className="divide-y divide-white/[0.09]">
      {rows.map((transaction) => {
        const isCredit = transaction.type === 'CREDIT';
        const sign = isCredit ? '+' : '−';
        const kindLabel = isCredit ? strings.credit : strings.repayment;
        const formatted = formatPaise(transaction.amountPaise);
        const alias = aliasMap.get(transaction.customerId) ?? null;
        const label = alias
          ? `${transaction.customerName} (${alias}) ${sign}${formatted} ${kindLabel}`
          : `${transaction.customerName} ${sign}${formatted} ${kindLabel}`;

        return (
          <li
            key={transaction.id}
            aria-label={label}
            className={`flex items-center gap-3 ${compact ? 'min-h-12 py-2.5' : 'min-h-14 py-3'}`}
          >
            <InitialsAvatar name={transaction.customerName} language={language} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="break-words text-base font-medium text-[#F5F5F4]">
                  {transaction.customerName}
                </span>
                {alias && (
                  <span className="break-words text-sm text-[#A1A1AA]">{alias}</span>
                )}
              </span>
              <time dateTime={transaction.createdAt} className="block text-xs text-[#A1A1AA]">
                {formatTimestamp(transaction.createdAt, language)}
              </time>
            </span>
            <span
              className={`shrink-0 text-right text-base font-semibold tabular-nums ${
                isCredit ? 'text-[#F5F5F4]' : 'text-[#3DD68C]'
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

export function CustomerList({
  rows,
  strings,
  language = 'en-IN',
}: {
  rows: CustomerRow[];
  strings: UiStrings;
  language?: Language;
}) {
  return (
    <ul className="divide-y divide-white/[0.09]">
      {rows.map((customer) => (
        <li key={customer.id} className="flex min-h-14 items-center gap-3 py-3">
          <InitialsAvatar name={customer.name} language={language} />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-base font-medium text-[#F5F5F4]">
              {customer.name}
            </span>
            {customer.alias && (
              <span className="block break-words text-xs text-[#A1A1AA]">{customer.alias}</span>
            )}
          </span>
          <span
            className={`shrink-0 text-right text-base font-semibold tabular-nums ${
              customer.balancePaise < 0
                ? 'text-[#3DD68C]'
                : customer.balancePaise === 0
                  ? 'text-[#A1A1AA]'
                  : 'text-[#F5F5F4]'
            }`}
          >
            {formatSignedBalance(customer.balancePaise, strings)}
          </span>
        </li>
      ))}
    </ul>
  );
}
