import type { TransactionRow } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { type UiStrings } from './strings';
import { formatPaise, formatTimestamp } from './view-helpers';

export function ListError({ strings, onRetry }: { strings: UiStrings; onRetry: () => void }) {
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <p className="text-base">{strings.listError}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-12 rounded-lg border-2 border-[#1F5F3F] bg-white px-4 text-base font-semibold text-[#1F5F3F]"
      >
        {strings.retry}
      </button>
    </div>
  );
}

export function TransactionList({ rows, strings, language }: { rows: TransactionRow[]; strings: UiStrings; language: Language }) {
  return (
    <ul className="mt-2 divide-y divide-[#1F5F3F]/15">
      {rows.map((transaction) => (
        <li
          key={transaction.id}
          aria-label={`${transaction.customerName} ${transaction.type === 'CREDIT' ? '+' : '−'}${formatPaise(transaction.amountPaise)} ${transaction.type === 'CREDIT' ? strings.credit : strings.repayment}`}
          className="flex min-h-12 items-center justify-between gap-3 py-2"
        >
          <span className="min-w-0">
            <span className="block break-words text-lg">{transaction.customerName}</span>
            <time dateTime={transaction.createdAt} className="block text-sm text-[#153B27]/80">
              {formatTimestamp(transaction.createdAt, language)}
            </time>
          </span>
          <span className="shrink-0 text-right text-lg font-semibold tabular-nums">
            {transaction.type === 'CREDIT' ? '+' : '−'}
            {formatPaise(transaction.amountPaise)}
            <span className="sr-only"> {transaction.type === 'CREDIT' ? strings.credit : strings.repayment}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
