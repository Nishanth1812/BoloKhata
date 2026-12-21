import { useEffect, useRef } from 'react';
import type { UiStrings } from './strings';
import { type DraftTransaction, formatPaise, formatSignedBalance } from './view-helpers';

/**
 * Spoken-only confirmation card shown while a write draft awaits the shopkeeper's verbal yes.
 * Intentionally has NO tap-to-confirm button.
 */
export function ConfirmationCard({
  draft,
  strings,
}: {
  draft: DraftTransaction;
  strings: UiStrings;
}) {
  // The amount and the "say yes" hint must not sit below the fold on a small phone.
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    // Braces matter: newer Chrome returns a Promise here, which React would call as the cleanup and crash.
    card.current?.scrollIntoView?.({ block: 'nearest' });
  }, [draft.amountPaise, draft.customerName]);

  const hasKnownPrior = draft.priorBalancePaise !== null || draft.isNewCustomer;
  const priorPaise = draft.priorBalancePaise ?? (draft.isNewCustomer ? 0 : null);
  const afterPaise =
    priorPaise !== null && Number.isSafeInteger(priorPaise + draft.amountPaise)
      ? priorPaise + draft.amountPaise
      : null;

  return (
    <section
      ref={card}
      aria-labelledby="confirm-card-heading"
      data-testid="confirmation-card"
      className="rounded-2xl border border-white/[0.09] bg-[#0D0D0F] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p id="confirm-card-heading" className="text-xs font-medium text-[#A1A1AA]">
            {strings.confirmTitle}
          </p>
          <p className="mt-0.5 break-words text-lg font-semibold text-[#F5F5F4]">
            {draft.customerName}
          </p>
        </div>

        {draft.isNewCustomer && (
          <span className="shrink-0 rounded-full border border-[#FFB000]/35 bg-[#FFB000]/12 px-2.5 py-0.5 text-xs font-medium text-[#FFB000]">
            {strings.newCustomerTag}
          </span>
        )}
      </div>

      <p className="mt-2 text-4xl font-bold leading-none tracking-tight tabular-nums text-[#F5F5F4]">
        {formatPaise(Math.abs(draft.amountPaise))}
      </p>

      {hasKnownPrior && priorPaise !== null && afterPaise !== null && (
        <dl className="mt-3 grid grid-cols-2 gap-4 border-t border-white/[0.09] pt-3">
          <div>
            <dt className="text-xs text-[#A1A1AA]">{strings.balanceBefore}</dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums text-[#A1A1AA]">
              {formatSignedBalance(priorPaise, strings)}
            </dd>
          </div>
          <div className="text-right">
            <dt className="text-xs text-[#A1A1AA]">{strings.balanceAfter}</dt>
            <dd
              className={`mt-0.5 text-base font-semibold tabular-nums ${
                afterPaise < 0 ? 'text-[#3DD68C]' : 'text-[#F5F5F4]'
              }`}
            >
              {formatSignedBalance(afterPaise, strings)}
            </dd>
          </div>
        </dl>
      )}

      <p className="mt-3 border-t border-white/[0.09] pt-2 text-sm text-[#A1A1AA]">
        {strings.confirmHint}
      </p>
    </section>
  );
}
