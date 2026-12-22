// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmationCard } from '@/components/voice/confirmation-card';
import { uiStrings } from '@/components/voice/strings';
import { getValidDraft } from '@/components/voice/view-helpers';
import { initialUi, type VoiceUi } from '@/hooks/voice-session-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: { root: Root; container: HTMLElement }[] = [];

function mountCard(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(element));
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

describe('confirmation card scrolling', () => {
  it('scrolls itself into view and unmounts cleanly when scrollIntoView returns a promise', () => {
    const scroll = vi.fn(() => Promise.resolve());
    HTMLElement.prototype.scrollIntoView = scroll;
    const draft = { customerName: 'Ramesh', amountPaise: 45000, priorBalancePaise: 80000, isNewCustomer: false };
    mountCard(<ConfirmationCard draft={draft} strings={uiStrings('en-IN')} />);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    expect(() => act(() => roots[0]!.root.unmount())).not.toThrow();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });
});

describe('getValidDraft', () => {
  it('accepts valid drafts and rejects missing or non-integer fields', () => {
    const base = initialUi('en-IN');
    expect(getValidDraft(base)).toBeNull();

    const withDraft = {
      ...base,
      draft: { customerName: ' Ramesh ', amountPaise: 45050, priorBalancePaise: 80000, isNewCustomer: false },
    } as VoiceUi;
    expect(getValidDraft(withDraft)).toEqual({
      customerName: 'Ramesh',
      amountPaise: 45050,
      priorBalancePaise: 80000,
      isNewCustomer: false,
    });

    const badAmount = {
      ...base,
      draft: { customerName: 'Ramesh', amountPaise: 45.5, priorBalancePaise: 0, isNewCustomer: false },
    } as VoiceUi;
    expect(getValidDraft(badAmount)).toBeNull();

    const emptyName = {
      ...base,
      draft: { customerName: '   ', amountPaise: 1000, priorBalancePaise: null, isNewCustomer: true },
    } as VoiceUi;
    expect(getValidDraft(emptyName)).toBeNull();

    const badPrior = {
      ...base,
      draft: { customerName: 'Ramesh', amountPaise: 1000, priorBalancePaise: '800', isNewCustomer: false },
    } as unknown as VoiceUi;
    expect(getValidDraft(badPrior)).toBeNull();
  });
});

describe('ConfirmationCard', () => {
  it('shows customer name, large rupee amount, before/after balances in integer paise, and NO confirm button', () => {
    const container = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'Ramesh', amountPaise: 45050, priorBalancePaise: 80000, isNewCustomer: false }}
        strings={uiStrings('en-IN')}
      />,
    );

    const card = container.querySelector('[data-testid="confirmation-card"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Ramesh');
    expect(card?.textContent).toContain('₹450.50');
    expect(card?.textContent).toContain('Before');
    expect(card?.textContent).toContain('₹800');
    expect(card?.textContent).toContain('After');
    expect(card?.textContent).toContain('₹1,250.50');
    expect(card?.textContent).not.toContain('New customer');
    expect(card?.textContent).toContain('Say yes to save');
    // Spoken confirmation only: never render any button inside the card.
    expect(card?.querySelectorAll('button')).toHaveLength(0);
  });

  it('shows the New customer tag and uses ₹0 as before balance when priorBalancePaise is null', () => {
    const container = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'Meera', amountPaise: 25000, priorBalancePaise: null, isNewCustomer: true }}
        strings={uiStrings('en-IN')}
      />,
    );

    const card = container.querySelector('[data-testid="confirmation-card"]');
    expect(card?.textContent).toContain('Meera');
    expect(card?.textContent).toContain('New customer');
    expect(card?.textContent).toContain('₹250');
    expect(card?.textContent).toContain('₹0');
    expect(card?.querySelectorAll('button')).toHaveLength(0);
  });

  it('handles advance balances cleanly and hides before/after when prior is unknown for an existing customer', () => {
    const advanceCard = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'Suresh', amountPaise: 5000, priorBalancePaise: -2000, isNewCustomer: false }}
        strings={uiStrings('en-IN')}
      />,
    );
    expect(advanceCard.textContent).toContain('₹20 advance');
    expect(advanceCard.textContent).toContain('₹30');

    const unknownCard = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'Suresh', amountPaise: 5000, priorBalancePaise: null, isNewCustomer: false }}
        strings={uiStrings('en-IN')}
      />,
    );
    expect(unknownCard.textContent).toContain('Suresh');
    expect(unknownCard.textContent).toContain('₹50');
    expect(unknownCard.querySelector('dl')).toBeNull();
  });

  it('localizes labels across hi-IN and te-IN', () => {
    const hi = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'अनीता', amountPaise: 30000, priorBalancePaise: null, isNewCustomer: true }}
        strings={uiStrings('hi-IN')}
      />,
    );
    expect(hi.textContent).toContain('नए ग्राहक');
    expect(hi.textContent).toContain('हाँ बोलें');

    const te = mountCard(
      <ConfirmationCard
        draft={{ customerName: 'అనిత', amountPaise: 30000, priorBalancePaise: null, isNewCustomer: true }}
        strings={uiStrings('te-IN')}
      />,
    );
    expect(te.textContent).toContain('కొత్త కస్టమర్');
    expect(te.textContent).toContain('అవును అని చెప్పండి');
  });
});
