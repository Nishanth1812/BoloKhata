'use client';

import { type KeyboardEvent, type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react';
import type { LedgerLists } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { CloseIcon } from './icons';
import { CustomerList, ListError, ListSkeleton, TransactionList } from './list-components';
import type { UiStrings } from './strings';

export type LedgerTab = 'ledger' | 'customers';
const SHEET_TABS: LedgerTab[] = ['ledger', 'customers'];

export function LedgerSheet({
  open,
  onClose,
  returnFocusRef,
  lists,
  strings,
  language,
  onRetry,
  initialTab = 'ledger',
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  lists: LedgerLists | null;
  strings: UiStrings;
  language: Language;
  onRetry: () => void;
  initialTab?: LedgerTab;
}) {
  const [tab, setTab] = useState<LedgerTab>(initialTab);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wasOpenRef = useRef(false);
  const savedFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      savedFocusRef.current =
        returnFocusRef.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }

      const activeIndex = SHEET_TABS.indexOf(tab);
      tabRefs.current[activeIndex >= 0 ? activeIndex : 0]?.focus();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
      const target = returnFocusRef.current ?? savedFocusRef.current;
      if (target && target.isConnected) target.focus();
      savedFocusRef.current = null;
    }
  }, [open, returnFocusRef, tab]);

  // Ensure focus returns if the dialog is closed directly by the browser (e.g. Escape key).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleDialogClose = () => {
      if (!wasOpenRef.current) return;
      wasOpenRef.current = false;
      onClose();
      const target = returnFocusRef.current ?? savedFocusRef.current;
      if (target && target.isConnected) target.focus();
      savedFocusRef.current = null;
    };
    dialog.addEventListener('close', handleDialogClose);
    return () => {
      dialog.removeEventListener('close', handleDialogClose);
    };
  }, [onClose, returnFocusRef]);

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === dialogRef.current) {
      onClose();
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SHEET_TABS.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + SHEET_TABS.length) % SHEET_TABS.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = SHEET_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = SHEET_TABS[nextIndex] as LedgerTab;
    setTab(nextTab);
    tabRefs.current[nextIndex]?.focus();
  }

  const labels: Record<LedgerTab, string> = {
    ledger: strings.tabLedger,
    customers: strings.tabCustomers,
  };

  const customers = lists?.customers.ok === true ? lists.customers.rows : undefined;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ledger-sheet-title"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={handleKeyDown}
      onClick={handleBackdropClick}
      className="ledger-sheet"
    >
      <div className="flex shrink-0 flex-col px-4 pt-2.5 pb-3">
        <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-white/20" />
        <div className="flex items-center justify-between gap-3">
          <h2 id="ledger-sheet-title" className="text-lg font-semibold text-[#F5F5F4]">
            {strings.ledgerTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.closeLedger}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#F5F5F4]"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <div
          role="tablist"
          aria-label={strings.tabsLabel}
          className="mt-2 grid grid-cols-2 gap-1 rounded-full border border-white/[0.09] bg-[#000000] p-1"
        >
          {SHEET_TABS.map((key, index) => {
            const selected = tab === key;
            return (
              <button
                key={key}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`tab-${key}`}
                aria-selected={selected}
                aria-controls={`panel-${key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(key)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`min-h-12 rounded-full px-3 text-sm font-medium transition-colors ${
                  selected ? 'bg-[#161619] text-[#F5F5F4]' : 'text-[#A1A1AA] hover:text-[#F5F5F4]'
                }`}
              >
                {labels[key]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <section
          role="tabpanel"
          id="panel-ledger"
          aria-labelledby="tab-ledger"
          hidden={tab !== 'ledger'}
          aria-busy={lists === null}
        >
          {lists === null ? (
            <ListSkeleton label={strings.loading} />
          ) : lists.transactions.ok === false ? (
            <ListError strings={strings} onRetry={onRetry} />
          ) : lists.transactions.rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#A1A1AA]">{strings.emptyTransactions}</p>
          ) : (
            <TransactionList
              rows={lists.transactions.rows}
              customers={customers}
              strings={strings}
              language={language}
            />
          )}
        </section>

        <section
          role="tabpanel"
          id="panel-customers"
          aria-labelledby="tab-customers"
          hidden={tab !== 'customers'}
          aria-busy={lists === null}
        >
          {lists === null ? (
            <ListSkeleton label={strings.loading} />
          ) : lists.customers.ok === false ? (
            <ListError strings={strings} onRetry={onRetry} />
          ) : lists.customers.rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#A1A1AA]">{strings.emptyCustomers}</p>
          ) : (
            <CustomerList rows={lists.customers.rows} strings={strings} language={language} />
          )}
        </section>
      </div>
    </dialog>
  );
}
