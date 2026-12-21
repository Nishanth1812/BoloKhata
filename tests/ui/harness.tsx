import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, vi } from 'vitest';
import { VoiceScreen } from '@/components/voice/voice-screen';
import type { SessionView } from '@/lib/api/voice-api';
import type { VoiceAdapters } from '@/lib/audio/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const SESSION_ID = '5f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f';

export function view(overrides: Partial<SessionView> = {}): SessionView {
  return {
    sessionId: SESSION_ID, state: 'Listening', version: 1, language: 'hi-IN', transcript: null, reply: null,
    audio: null, committedTransactionId: null, listenAfterSpeak: true, ...overrides,
  };
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function apiError(status: number, code: string): Response {
  return json(status, { error: { code, message: 'Server text that must not be shown.' } });
}

type Call = { method: string; route: string; body: unknown };
type Reply = Response | Error;

/** Routes: 'POST /api/voice/turn' etc. Each queue entry answers one request in order. An Error rejects the fetch. */
export function installApi(script: Record<string, Reply[]>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    const method = init?.method ?? 'GET';
    const route = url.pathname.replace(/^\/api\/voice\/session\/[^/]+$/, '/api/voice/session/:id');
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, route: `${method} ${route}`, body });
    const queue = script[`${method} ${route}`];
    // Ledger lists load on mount; tests that do not script them get an empty ledger instead of a throw.
    if (!queue && method === 'GET' && route === '/api/customers') return json(200, { customers: [] });
    if (!queue && method === 'GET' && route === '/api/transactions') return json(200, { transactions: [] });
    const next = queue?.shift();
    if (!next) throw new Error(`unexpected request ${method} ${url.pathname}`);
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    count: (key: string) => calls.filter((call) => call.route === key).length,
    lastBody: (key: string) => calls.filter((call) => call.route === key).at(-1)?.body,
  };
}

type Mounted = { container: HTMLElement; unmount: () => void };
const mounted: Mounted[] = [];

export function renderScreen(adapters: VoiceAdapters): Mounted {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(screen(adapters));
  });
  const entry: Mounted = {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
  mounted.push(entry);
  return entry;
}

function screen(adapters: VoiceAdapters): ReactElement {
  return <VoiceScreen adapters={adapters} />;
}

afterEach(() => {
  for (const entry of mounted.splice(0)) {
    try {
      entry.unmount();
    } catch {
      // Already unmounted by the test.
    }
  }
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

/** Lets pending promise chains (fetch mocks, adapters) settle inside act. */
export async function tick(rounds = 4) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

export async function press(element: HTMLElement) {
  await act(async () => {
    element.click();
  });
  await tick();
}

export function findButton(container: HTMLElement, label: string | RegExp): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll('button')).find((button) => {
    const text = button.textContent?.trim() ?? '';
    const aria = button.getAttribute('aria-label') ?? '';
    return typeof label === 'string' ? text === label || aria === label : label.test(text) || label.test(aria);
  });
  if (!match) throw new Error(`no button labelled ${String(label)}`);
  return match;
}

export function primaryButton(container: HTMLElement): HTMLButtonElement {
  const primary = container.querySelector<HTMLButtonElement>(
    'section[aria-label="Voice control"] button, section[aria-label="आवाज़ नियंत्रण"] button, section[aria-label="వాయిస్ నియంత్రణ"] button',
  );
  if (!primary) throw new Error('no primary control');
  return primary;
}

export function statusText(container: HTMLElement): string {
  return container.querySelector('[role="status"]')?.textContent ?? '';
}

export function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export function typedInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('#typed-input');
  if (!input) throw new Error('typed input not shown');
  return input;
}

export async function openTyping(container: HTMLElement): Promise<HTMLInputElement> {
  if (!container.querySelector('#typed-input')) {
    await press(findButton(container, /^(Type instead|लिखकर बताएं|బదులుగా టైప్ చేయండి)$/));
  }
  return typedInput(container);
}

export async function openLedgerSheet(container: HTMLElement): Promise<HTMLDialogElement> {
  await press(findButton(container, /^(Ledger|खाता|ఖాతా)$/));
  const dialog = container.querySelector<HTMLDialogElement>('dialog');
  if (!dialog) throw new Error('ledger sheet dialog not found');
  return dialog;
}

/** Switches to English before starting a session for tests that assert English voice copy. */
export async function selectLanguage(container: HTMLElement, code: 'hi-IN' | 'te-IN' | 'en-IN') {
  const radio = container.querySelector<HTMLInputElement>(`input[name="language"][value="${code}"]`);
  if (!radio) throw new Error(`no language radio for ${code}`);
  await press(radio);
}

/** Polls a check across event-loop turns so asynchronous UI updates land inside act. */
export async function waitFor(check: () => void, attempts = 60) {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      check();
      return;
    } catch (error) {
      lastError = error;
      await tick(1);
    }
  }
  throw lastError;
}
