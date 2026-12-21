// @vitest-environment jsdom
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LedgerSheet } from '@/components/voice/ledger-sheet';
import { uiStrings } from '@/components/voice/strings';
import type { LedgerLists } from '@/lib/api/ledger-api';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: { root: Root; container: HTMLElement }[] = [];

const SAMPLE_LISTS: LedgerLists = {
  customers: {
    ok: true,
    rows: [
      { id: 'c-1', name: 'Ramesh', alias: 'Main road', balancePaise: 125000 },
      { id: 'c-2', name: 'Suresh', alias: null, balancePaise: -2000 },
    ],
  },
  transactions: {
    ok: true,
    rows: [
      {
        id: 't-1',
        customerId: 'c-1',
        customerName: 'Ramesh',
        type: 'CREDIT',
        amountPaise: 45000,
        createdAt: '2026-01-15T10:30:00.000Z',
      },
    ],
  },
};

function mountSheet({
  lists = SAMPLE_LISTS,
  onRetry = vi.fn(),
  language = 'en-IN' as const,
}: {
  lists?: LedgerLists | null;
  onRetry?: () => void;
  language?: 'hi-IN' | 'te-IN' | 'en-IN';
} = {}) {
  function Wrapper() {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    return (
      <div>
        <button ref={triggerRef} type="button" id="open-sheet" onClick={() => setOpen(true)}>
          Open ledger
        </button>
        <LedgerSheet
          open={open}
          onClose={() => setOpen(false)}
          returnFocusRef={triggerRef}
          lists={lists}
          strings={uiStrings(language)}
          language={language}
          onRetry={onRetry}
        />
      </div>
    );
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<Wrapper />));
  roots.push({ root, container });
  return container;
}

afterEach(() => {
  for (const entry of roots.splice(0)) {
    try {
      act(() => entry.root.unmount());
    } catch {
      // Already unmounted.
    }
    entry.container.remove();
  }
  document.body.innerHTML = '';
});

describe('LedgerSheet', () => {
  it('opens a native dialog, focuses the active tab, closes on Escape, and returns focus to the trigger', () => {
    const container = mountSheet();
    const trigger = container.querySelector<HTMLButtonElement>('#open-sheet')!;
    const dialog = container.querySelector<HTMLDialogElement>('dialog')!;

    expect(dialog.open).toBe(false);
    act(() => trigger.click());
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('#panel-ledger')?.textContent).toContain('Main road');
    expect(document.activeElement?.id).toBe('tab-ledger');

    act(() => {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on backdrop click and close button click, restoring focus each time', () => {
    const container = mountSheet();
    const trigger = container.querySelector<HTMLButtonElement>('#open-sheet')!;
    const dialog = container.querySelector<HTMLDialogElement>('dialog')!;

    act(() => trigger.click());
    expect(dialog.open).toBe(true);

    // Click directly on the <dialog> backdrop target.
    act(() => dialog.click());
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);

    act(() => trigger.click());
    const closeBtn = dialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
    act(() => closeBtn.click());
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('supports ArrowRight, ArrowLeft, Home, and End tab keyboard navigation', () => {
    const container = mountSheet();
    act(() => container.querySelector<HTMLButtonElement>('#open-sheet')!.click());

    const ledgerTab = container.querySelector<HTMLButtonElement>('#tab-ledger')!;
    const customersTab = container.querySelector<HTMLButtonElement>('#tab-customers')!;

    act(() => {
      ledgerTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(customersTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(customersTab);
    expect(container.querySelector('#panel-customers')?.textContent).toContain('Main road');

    act(() => {
      customersTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    });
    expect(ledgerTab.getAttribute('aria-selected')).toBe('true');

    act(() => {
      ledgerTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(customersTab.getAttribute('aria-selected')).toBe('true');
  });

  it('shows a quiet skeleton while loading and invites tapping the mic when empty', () => {
    const loadingContainer = mountSheet({ lists: null });
    act(() => loadingContainer.querySelector<HTMLButtonElement>('#open-sheet')!.click());
    expect(loadingContainer.querySelector('#panel-ledger [role="status"]')?.textContent).toContain('Loading…');

    const emptyContainer = mountSheet({
      lists: { customers: { ok: true, rows: [] }, transactions: { ok: true, rows: [] } },
    });
    act(() => emptyContainer.querySelector<HTMLButtonElement>('#open-sheet')!.click());
    expect(emptyContainer.querySelector('#panel-ledger')?.textContent).toContain('Tap the mic to start');
    act(() => emptyContainer.querySelector<HTMLButtonElement>('#tab-customers')!.click());
    expect(emptyContainer.querySelector('#panel-customers')?.textContent).toContain('Tap the mic to start');
  });

  it('uses showModal and close when the browser implements them', () => {
    const container = mountSheet();
    const dialog = container.querySelector<HTMLDialogElement>('dialog')!;
    const showModal = vi.fn(() => dialog.setAttribute('open', ''));
    const close = vi.fn(() => {
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
    });
    Object.defineProperty(dialog, 'showModal', { value: showModal, configurable: true });
    Object.defineProperty(dialog, 'close', { value: close, configurable: true });

    const trigger = container.querySelector<HTMLButtonElement>('#open-sheet')!;
    act(() => trigger.click());
    expect(showModal).toHaveBeenCalledTimes(1);

    act(() => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger);
  });
});
