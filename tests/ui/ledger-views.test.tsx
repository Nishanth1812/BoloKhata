// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { formatTimestamp, getInitials } from '@/components/voice/view-helpers';
import { createFakePlayer, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import {
  apiError,
  findButton,
  installApi,
  json,
  openLedgerSheet,
  press,
  primaryButton,
  renderScreen,
  selectLanguage,
  tick,
  view,
  waitFor,
} from './harness';

const adaptersWith = (transcripts: string[] = []) => ({
  recorder: createScriptedRecorder(),
  speech: createScriptedSpeech(transcripts),
  player: createFakePlayer(),
});

const customersJson = (rows: unknown[]) => json(200, { customers: rows });
const transactionsJson = (rows: unknown[]) => json(200, { transactions: rows });

const ramesh800 = { id: 'c-1', name: 'Ramesh', alias: null, balancePaise: 80000 };
const credit45050 = {
  id: 't-1', customerId: 'c-1', customerName: 'Ramesh', type: 'CREDIT', amountPaise: 45050, createdAt: '2026-01-15T10:30:00.000Z',
};
const repayment200 = {
  id: 't-2', customerId: 'c-2', customerName: 'Suresh', type: 'REPAYMENT', amountPaise: 20000, createdAt: '2026-01-14T09:00:00.000Z',
};

function panel(container: HTMLElement, viewName: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(`#panel-${viewName}`);
  if (!element) throw new Error(`no panel ${viewName}`);
  return element;
}

function tabButton(container: HTMLElement, viewName: string): HTMLButtonElement {
  const element = container.querySelector<HTMLButtonElement>(`#tab-${viewName}`);
  if (!element) throw new Error(`no tab ${viewName}`);
  return element;
}

/** These tests assert Hindi copy, so they choose Hindi; the app opens in English. */
async function renderHindi(adapters: Parameters<typeof renderScreen>[0]) {
  const screen = renderScreen(adapters);
  await selectLanguage(screen.container, 'hi-IN');
  return screen;
}

describe('ledger and customers views', () => {
  it('shows a localized loading skeleton before the lists arrive', async () => {
    installApi({
      'GET /api/customers': [customersJson([ramesh800])],
      'GET /api/transactions': [transactionsJson([])],
    });
    // Switch language without letting the pending list requests settle, so the skeleton is still up.
    const { container } = renderScreen(adaptersWith());
    act(() => container.querySelector<HTMLInputElement>('input[name="language"][value="hi-IN"]')?.click());
    const header = container.querySelector('header');
    expect(header?.textContent).toContain('लोड हो रहा है…');
    expect(panel(container, 'ledger').textContent).toContain('लोड हो रहा है…');
    await tick();
    await waitFor(() => expect(header?.textContent).toContain('₹800'));
    expect(header?.textContent).not.toContain('लोड हो रहा है…');
  });

  it('totals outstanding credit from server balances in integer paise, excluding advances, with Indian grouping', async () => {
    installApi({
      'GET /api/customers': [customersJson([
        { id: 'c-1', name: 'Ramesh', alias: null, balancePaise: 123456789 },
        { id: 'c-2', name: 'Suresh', alias: null, balancePaise: -500 },
        { id: 'c-3', name: 'Lakshmi', alias: null, balancePaise: 303 },
      ])],
      'GET /api/transactions': [transactionsJson([])],
    });
    const { container } = await renderHindi(adaptersWith());
    const header = container.querySelector('header');
    await waitFor(() => expect(header?.textContent).toContain('₹12,34,570.92'));
    expect(header?.textContent).not.toContain('12,34,570.919999');

    await openLedgerSheet(container);
    await press(tabButton(container, 'customers'));
    expect(panel(container, 'customers').textContent).toContain('₹5 अग्रिम');
    expect(panel(container, 'customers').textContent).toContain('₹12,34,567.89');
  });

  it('renders signed transaction rows with names and timestamps in the sheet, marking credit or repayment for readers', async () => {
    installApi({
      'GET /api/customers': [customersJson([ramesh800])],
      'GET /api/transactions': [transactionsJson([credit45050, repayment200])],
    });
    const { container } = await renderHindi(adaptersWith());
    await openLedgerSheet(container);
    await waitFor(() => expect(panel(container, 'ledger').textContent).toContain('+₹450.50'));
    const ledger = panel(container, 'ledger').textContent ?? '';
    expect(ledger).toContain('Ramesh');
    expect(ledger).toContain('−₹200');
    expect(ledger).toContain('Suresh');
    const time = panel(container, 'ledger').querySelector('time');
    expect(time?.getAttribute('datetime')).toBe('2026-01-15T10:30:00.000Z');
    expect(time?.textContent).toContain('2026');
    expect(panel(container, 'ledger').querySelector('li')?.getAttribute('aria-label')).toContain('उधार दिया');
  });

  it('switches tabs inside the sheet with arrow keys without refetching already loaded data', async () => {
    const api = installApi({
      'GET /api/customers': [customersJson([ramesh800, { id: 'c-4', name: 'Sita', alias: 'Sita didi', balancePaise: 100 }])],
      'GET /api/transactions': [transactionsJson([credit45050])],
    });
    const { container } = await renderHindi(adaptersWith());
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(1));

    await openLedgerSheet(container);
    expect(tabButton(container, 'ledger').getAttribute('aria-selected')).toBe('true');
    expect(panel(container, 'ledger').hidden).toBe(false);
    expect(panel(container, 'customers').hidden).toBe(true);

    await press(tabButton(container, 'customers'));
    expect(tabButton(container, 'customers').getAttribute('aria-selected')).toBe('true');
    expect(panel(container, 'customers').hidden).toBe(false);
    expect(panel(container, 'customers').textContent).toContain('Sita didi');
    expect(api.count('GET /api/customers')).toBe(1);
    expect(api.count('GET /api/transactions')).toBe(1);

    await act(async () => {
      tabButton(container, 'customers').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    await tick();
    expect(tabButton(container, 'ledger').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabButton(container, 'ledger'));
    expect(api.count('GET /api/customers')).toBe(1);
  });

  it('shows the refreshed balance and transaction after a committed transaction', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({
        language: 'en-IN', version: 2, state: 'Completed', reply: { text: 'Recorded.' }, committedTransactionId: 'tx-new',
        balance: { customerName: 'Ramesh', amountPaise: 125000 }, listenAfterSpeak: false,
      }))],
      'GET /api/customers': [
        customersJson([ramesh800]),
        customersJson([ramesh800]),
        customersJson([{ ...ramesh800, balancePaise: 125000 }]),
      ],
      'GET /api/transactions': [
        transactionsJson([]),
        transactionsJson([]),
        transactionsJson([{ ...credit45050, amountPaise: 45000 }]),
      ],
    });
    const { container } = await renderHindi(adaptersWith(['Ramesh ko 450 udhaar']));
    await selectLanguage(container, 'en-IN');
    const header = container.querySelector('header');
    await waitFor(() => expect(header?.textContent).toContain('₹800'));

    await press(primaryButton(container));
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(2));
    await press(findButton(container, 'Done speaking'));
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(3));
    await waitFor(() => expect(header?.textContent).toContain('₹1,250'));

    await openLedgerSheet(container);
    expect(panel(container, 'ledger').textContent).toContain('+₹450');
  });

  it('shows localized empty states inviting the user to tap the mic', async () => {
    installApi({});
    const { container } = await renderHindi(adaptersWith());
    await waitFor(() => expect(panel(container, 'ledger').textContent).toContain('शुरू करने के लिए माइक दबाएं'));
    await openLedgerSheet(container);
    expect(panel(container, 'ledger').textContent).toContain('अभी कोई लेन-देन नहीं हुआ');
    await press(tabButton(container, 'customers'));
    expect(panel(container, 'customers').textContent).toContain('अभी कोई ग्राहक नहीं है');
    expect(panel(container, 'customers').textContent).toContain('शुरू करने के लिए माइक दबाएं');
  });

  it('shows a localized list error with retry, without blanking the other list, and retry reloads', async () => {
    const api = installApi({
      'GET /api/customers': [
        apiError(503, 'not_configured'),
        customersJson([ramesh800]),
      ],
      'GET /api/transactions': [transactionsJson([credit45050]), transactionsJson([credit45050])],
    });
    const { container } = await renderHindi(adaptersWith());
    await openLedgerSheet(container);
    await waitFor(() => expect(panel(container, 'ledger').textContent).toContain('+₹450.50'));
    await press(tabButton(container, 'customers'));
    expect(panel(container, 'customers').textContent).toContain('यह सूची लोड नहीं हुई');

    await press(findButton(panel(container, 'customers'), 'फिर कोशिश करें'));
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(2));
    await waitFor(() => expect(panel(container, 'customers').textContent).toContain('Ramesh'));
    expect(container.querySelector('header')?.textContent).toContain('₹800');
  });

  it('shows empty lists on 401 before a session exists, then reloads once starting a session establishes the workspace', async () => {
    installApi({
      'POST /api/voice/session': [json(201, view())],
      'GET /api/customers': [
        apiError(401, 'unauthorized'),
        customersJson([ramesh800]),
      ],
      'GET /api/transactions': [
        apiError(401, 'unauthorized'),
        transactionsJson([credit45050]),
      ],
    });
    const { container } = await renderHindi(adaptersWith());
    await waitFor(() => expect(container.querySelector('header')?.textContent).toContain('₹0'));
    expect(container.querySelector('header')?.textContent).not.toContain('फिर कोशिश करें');

    await press(primaryButton(container));
    await waitFor(() => expect(container.querySelector('header')?.textContent).toContain('₹800'));
    await openLedgerSheet(container);
    expect(panel(container, 'ledger').textContent).toContain('+₹450.50');
  });

  it('changing language moves the example and tab labels, and the selector locks during a live session', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'te-IN' }))],
    });
    const { container } = await renderHindi(adaptersWith());
    await tick();
    expect(container.textContent).toContain('रमेश को 450 रुपये का सामान उधार दिया।');

    await selectLanguage(container, 'te-IN');
    expect(container.textContent).toContain('రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.');
    expect(tabButton(container, 'ledger').textContent).toContain('ఇటీవలి లావాదేవీలు');
    expect(tabButton(container, 'customers').textContent).toContain('కస్టమర్లు');

    await press(primaryButton(container));
    expect(api.lastBody('POST /api/voice/session')).toEqual({ language: 'te-IN' });
    const fieldset = container.querySelector('fieldset');
    expect(fieldset?.hasAttribute('disabled')).toBe(true);
    const hindi = container.querySelector<HTMLInputElement>('input[value="hi-IN"]');
    if (!hindi) throw new Error('no Hindi radio');
    await act(async () => {
      hindi.click();
    });
    expect(container.textContent).toContain('రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.');

    await press(findButton(container, 'సంభాషణ ముగించండి'));
    expect(container.querySelector('fieldset')?.hasAttribute('disabled')).toBe(false);
  });

  it('joins customer aliases onto transaction rows so two customers with the same name are distinct', async () => {
    installApi({
      'GET /api/customers': [customersJson([
        { id: 'c-anita-1', name: 'Anita', alias: 'Near temple', balancePaise: 30000 },
        { id: 'c-anita-2', name: 'Anita', alias: 'School road', balancePaise: 50000 },
      ])],
      'GET /api/transactions': [transactionsJson([
        { id: 't-a1', customerId: 'c-anita-1', customerName: 'Anita', type: 'CREDIT', amountPaise: 30000, createdAt: '2026-01-15T10:30:00.000Z' },
        { id: 't-a2', customerId: 'c-anita-2', customerName: 'Anita', type: 'CREDIT', amountPaise: 50000, createdAt: '2026-01-15T11:00:00.000Z' },
      ])],
    });
    const { container } = await renderHindi(adaptersWith());
    await selectLanguage(container, 'en-IN');
    const header = container.querySelector('header');
    await waitFor(() => expect(header?.textContent).toContain('2 customers owe'));

    // Mobile idle stage shows the last 3 ledger entries with aliases
    expect(container.textContent).toContain('Near temple');
    expect(container.textContent).toContain('School road');

    await openLedgerSheet(container);
    const items = Array.from(panel(container, 'ledger').querySelectorAll('li'));
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('Near temple');
    expect(items[0]?.getAttribute('aria-label')).toContain('Near temple');
    expect(items[1]?.textContent).toContain('School road');
    expect(items[1]?.getAttribute('aria-label')).toContain('School road');
  });

  it('formats today and yesterday timestamps relatively via Intl and preserves grapheme initials', () => {
    const now = new Date('2026-12-21T07:30:00.000Z');
    const today = new Date('2026-12-21T07:08:00.000Z').toISOString();
    const yesterday = new Date('2026-12-20T18:15:00.000Z').toISOString();
    const older = '2026-01-15T10:30:00.000Z';

    expect(formatTimestamp(today, 'en-IN', now)).toMatch(/^Today, /);
    expect(formatTimestamp(yesterday, 'en-IN', now)).toMatch(/^Yesterday, /);
    expect(formatTimestamp(older, 'en-IN', now)).toContain('2026');
    expect(getInitials('Ramesh Kumar', 'en-IN')).toBe('RK');
    expect(getInitials('रमेश', 'hi-IN')).toBe('र');
    expect(getInitials('రమేష్', 'te-IN')).toBe('ర');
  });

  it('renders a persistent two-pane ledger on desktop without a sheet button or duplicate total', async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes('1024px'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      })),
    });

    try {
      installApi({
        'GET /api/customers': [customersJson([
          { id: 'c-1', name: 'Anita', alias: 'Near temple', balancePaise: 45000 },
          { id: 'c-2', name: 'Anita', alias: 'School road', balancePaise: 25000 },
        ])],
        'GET /api/transactions': [transactionsJson([
          { id: 't-1', customerId: 'c-1', customerName: 'Anita', type: 'CREDIT', amountPaise: 45000, createdAt: '2026-01-15T10:30:00.000Z' },
        ])],
      });

      const { container } = await renderHindi(adaptersWith());
      await selectLanguage(container, 'en-IN');

      const aside = container.querySelector('aside');
      expect(aside).toBeTruthy();
      await waitFor(() => expect(aside?.textContent).toContain('₹700'));
      expect(aside?.textContent).toContain('2 customers owe');
      expect(aside?.textContent).toContain('Near temple');
      expect(aside?.textContent).toContain('School road');

      // Mobile sheet and Ledger trigger button must not exist on desktop.
      expect(container.querySelector('dialog')).toBeNull();
      const ledgerButtons = Array.from(container.querySelectorAll('button')).filter(
        (btn) => btn.textContent?.trim() === 'Ledger',
      );
      expect(ledgerButtons).toHaveLength(0);

      // Total outstanding must not be duplicated in the left header.
      expect(container.querySelector('header')?.textContent).not.toContain('₹700');
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      });
    }
  });
});
