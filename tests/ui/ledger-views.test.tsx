// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { createFakePlayer, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import { apiError, findButton, installApi, json, press, primaryButton, renderScreen, tick, view, waitFor } from './harness';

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

function retryButtons(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button')).filter(
    (button) => button.textContent?.trim() === 'फिर कोशिश करें',
  );
}

describe('ledger and customers views', () => {
  it('shows a localized loading state before the lists arrive', async () => {
    installApi({
      'GET /api/customers': [customersJson([ramesh800])],
      'GET /api/transactions': [transactionsJson([])],
    });
    const { container } = renderScreen(adaptersWith());
    expect(panel(container, 'speak').textContent).toContain('लोड हो रहा है…');
    await tick();
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹800'));
    expect(panel(container, 'speak').textContent).not.toContain('लोड हो रहा है…');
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
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹12,34,570.92'));
    expect(panel(container, 'speak').textContent).not.toContain('12,34,570.919999');

    // The second customers fetch (on tab switch) is scripted by the harness default empty ledger,
    // so only assert the advance label from this first load before switching.
    expect(panel(container, 'customers').textContent).toContain('₹5 अग्रिम');
    expect(panel(container, 'customers').textContent).toContain('₹12,34,567.89');
  });

  it('renders signed transaction rows with names and timestamps, and marks credit or repayment for readers', async () => {
    installApi({
      'GET /api/customers': [customersJson([ramesh800])],
      'GET /api/transactions': [transactionsJson([credit45050, repayment200])],
    });
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('+₹450.50'));
    const speak = panel(container, 'speak').textContent ?? '';
    expect(speak).toContain('Ramesh');
    expect(speak).toContain('−₹200');
    expect(speak).toContain('Suresh');
    const time = panel(container, 'speak').querySelector('time');
    expect(time?.getAttribute('datetime')).toBe('2026-01-15T10:30:00.000Z');
    expect(time?.textContent).toContain('2026');
    expect(panel(container, 'speak').querySelector('li')?.getAttribute('aria-label')).toContain('उधार दिया');
  });

  it('switches panels with the tab bar, marks the selected tab, refetches on tab focus, and supports arrow keys', async () => {
    const api = installApi({
      'GET /api/customers': [
        customersJson([ramesh800]),
        customersJson([ramesh800, { id: 'c-4', name: 'Sita', alias: 'Sita didi', balancePaise: 100 }]),
        customersJson([ramesh800]),
      ],
      'GET /api/transactions': [transactionsJson([]), transactionsJson([]), transactionsJson([])],
    });
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(1));
    expect(panel(container, 'speak').hidden).toBe(false);
    expect(panel(container, 'ledger').hidden).toBe(true);
    expect(panel(container, 'customers').hidden).toBe(true);
    expect(tabButton(container, 'speak').getAttribute('aria-selected')).toBe('true');

    await press(tabButton(container, 'ledger'));
    expect(tabButton(container, 'ledger').getAttribute('aria-selected')).toBe('true');
    expect(panel(container, 'ledger').hidden).toBe(false);
    expect(panel(container, 'speak').hidden).toBe(true);
    expect(api.count('GET /api/customers')).toBe(2);

    const customersTab = tabButton(container, 'customers');
    await press(customersTab);
    await waitFor(() => expect(panel(container, 'customers').textContent).toContain('Ramesh'));
    expect(customersTab.getAttribute('aria-selected')).toBe('true');
    expect(panel(container, 'customers').hidden).toBe(false);

    await act(async () => {
      tabButton(container, 'speak').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await tick();
    expect(tabButton(container, 'ledger').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabButton(container, 'ledger'));
  });

  it('shows the refreshed balance and transaction after a committed transaction', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({
        version: 2, state: 'Completed', reply: { text: 'Recorded.' }, committedTransactionId: 'tx-new',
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
    const { container } = renderScreen(adaptersWith(['Ramesh ko 450 udhaar']));
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹800'));

    await press(primaryButton(container));
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(2));
    await press(findButton(container, 'Done speaking'));
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(3));
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹1,250'));
    expect(panel(container, 'speak').textContent).toContain('+₹450');
  });

  it('shows localized empty states for transactions and customers', async () => {
    installApi({});
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('अभी कोई लेन-देन नहीं हुआ'));
    await press(tabButton(container, 'customers'));
    await waitFor(() => expect(panel(container, 'customers').textContent).toContain('अभी कोई ग्राहक नहीं है।'));
    await press(tabButton(container, 'ledger'));
    expect(panel(container, 'ledger').textContent).toContain('अभी कोई लेन-देन नहीं हुआ');
  });

  it('shows a localized list error with retry, without blanking the other list, and retry reloads', async () => {
    const api = installApi({
      'GET /api/customers': [
        apiError(503, 'not_configured'),
        customersJson([ramesh800]),
      ],
      'GET /api/transactions': [transactionsJson([credit45050]), transactionsJson([credit45050])],
    });
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('यह सूची लोड नहीं हुई'));
    expect(panel(container, 'speak').textContent).toContain('+₹450.50');
    const speakRetries = retryButtons(panel(container, 'speak'));
    expect(speakRetries).toHaveLength(1);

    await press(speakRetries[0] as HTMLButtonElement);
    await waitFor(() => expect(api.count('GET /api/customers')).toBe(2));
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹800'));
    expect(panel(container, 'speak').textContent).not.toContain('यह सूची लोड नहीं हुई');
  });

  it('reloads the lists once starting a session establishes the workspace', async () => {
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
    const { container } = renderScreen(adaptersWith());
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('यह सूची लोड नहीं हुई'));

    await press(primaryButton(container));
    await waitFor(() => expect(panel(container, 'speak').textContent).toContain('₹800'));
    expect(panel(container, 'speak').textContent).toContain('+₹450.50');
    expect(panel(container, 'speak').textContent).not.toContain('यह सूची लोड नहीं हुई');
  });

  it('changing language moves the example and tab labels, and the selector locks during a live session', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'te-IN' }))],
    });
    const { container } = renderScreen(adaptersWith());
    await tick();
    expect(panel(container, 'speak').textContent).toContain('रमेश को 450 रुपये का सामान उधार दिया।');

    const telugu = container.querySelector<HTMLInputElement>('input[value="te-IN"]');
    if (!telugu) throw new Error('no Telugu radio');
    await press(telugu);
    expect(panel(container, 'speak').textContent).toContain('రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.');
    expect(tabButton(container, 'ledger').textContent).toContain('ఖాతా');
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
    expect(panel(container, 'speak').textContent).toContain('రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.');

    await press(findButton(container, 'End conversation'));
    expect(container.querySelector('fieldset')?.hasAttribute('disabled')).toBe(false);
  });
});
