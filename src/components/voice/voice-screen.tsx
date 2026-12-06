'use client';

import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { MAX_TRANSCRIPT_CHARS, type VoiceUi, useVoiceSession } from '@/hooks/use-voice-session';
import { type LedgerLists, type TransactionRow, fetchLedger } from '@/lib/api/ledger-api';
import { createFakeAdapters } from '@/lib/audio/fakes';
import type { Language, VoiceAdapters } from '@/lib/audio/types';
import { formatRupees } from '@/modules/ledger/money';
import { type UiStrings, uiStrings } from './strings';

const LANGUAGES: { code: Language; native: string; english: string }[] = [
  { code: 'hi-IN', native: 'हिन्दी', english: 'Hindi' },
  { code: 'te-IN', native: 'తెలుగు', english: 'Telugu' },
  { code: 'en-IN', native: 'English', english: 'English (India)' },
];

type ViewTab = 'speak' | 'ledger' | 'customers';
const VIEW_TABS: ViewTab[] = ['speak', 'ledger', 'customers'];

/** Scripted fakes keep the page usable in dev and tests without a microphone or speech provider. */
const defaultAdapters = createFakeAdapters();

export function VoiceScreen({ adapters = defaultAdapters }: { adapters?: VoiceAdapters }) {
  const voice = useVoiceSession(adapters);
  const { ui } = voice;
  const strings = uiStrings(ui.language);
  const [typed, setTyped] = useState('');
  const [tab, setTab] = useState<ViewTab>('speak');
  const [lists, setLists] = useState<LedgerLists | null>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const previousPhase = useRef(ui.phase);
  const refreshSeq = useRef(0);
  const lastCommitted = useRef<string | null>(null);

  const refreshLedger = useCallback(() => {
    const seq = ++refreshSeq.current;
    void fetchLedger().then((result) => {
      if (seq === refreshSeq.current) setLists(result);
    });
  }, []);

  useEffect(() => {
    refreshLedger();
    const onFocus = () => refreshLedger();
    window.addEventListener('focus', onFocus);
    return () => {
      refreshSeq.current += 1;
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshLedger]);

  // Starting a session is what issues the workspace cookie, so lists asked before that can only succeed afterwards.
  const hadSession = useRef(false);
  useEffect(() => {
    if (ui.hasSession && !hadSession.current) refreshLedger();
    hadSession.current = ui.hasSession;
  }, [ui.hasSession, refreshLedger]);

  // A verified commit is the moment the server has data the lists do not show yet.
  useEffect(() => {
    const committed = ui.committedTransactionId;
    if (committed && committed !== lastCommitted.current) {
      lastCommitted.current = committed;
      refreshLedger();
    }
  }, [ui.committedTransactionId, refreshLedger]);

  // Keep focus on the primary control after a turn, but never pull it away from the other views.
  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = ui.phase;
    if (tab !== 'speak' || was === ui.phase) return;
    const returned = was === 'processing' || was === 'speaking' || was === 'requesting-mic';
    const lost = !document.activeElement || document.activeElement === document.body;
    if ((returned && !isBusy(ui.phase)) || lost) primaryRef.current?.focus();
  }, [ui.phase, tab]);

  const sessionLive = ui.hasSession && !ui.closed;
  const busy = isBusy(ui.phase);
  const primary = primaryControl(voice, ui);
  const totalOutstandingPaise =
    lists?.customers.ok === true
      ? lists.customers.rows.reduce((sum, customer) => (customer.balancePaise > 0 ? sum + customer.balancePaise : sum), 0)
      : null;

  function onSubmitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = typed;
    setTyped('');
    void voice.submitText(text);
  }

  function selectTab(next: ViewTab) {
    setTab(next);
    refreshLedger();
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % VIEW_TABS.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + VIEW_TABS.length) % VIEW_TABS.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = VIEW_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    selectTab(VIEW_TABS[nextIndex] as ViewTab);
    tabRefs.current[nextIndex]?.focus();
  }

  const tabLabels: Record<ViewTab, string> = { speak: strings.tabSpeak, ledger: strings.tabLedger, customers: strings.tabCustomers };
  const recent = lists?.transactions.ok === true ? lists.transactions.rows.slice(0, 5) : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 bg-[#FAF6EE] px-4 py-6 text-[#153B27]">
      <header>
        <h1 className="text-4xl font-bold tracking-tight text-[#1F5F3F]">BoloKhata</h1>
        <p className="mt-1 text-lg">Your voice. Your ledger.</p>
      </header>

      <fieldset className="flex flex-col gap-2" disabled={sessionLive}>
        <legend className="mb-1 text-base font-semibold">Language / भाषा / భాష</legend>
        <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
          {LANGUAGES.map((option) => (
            <label
              key={option.code}
              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 px-2 py-2 text-center text-base ${
                ui.language === option.code ? 'border-[#1F5F3F] bg-[#1F5F3F] text-[#FAF6EE]' : 'border-[#1F5F3F] bg-white text-[#1F5F3F]'
              } has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70`}
            >
              <input
                type="radio"
                name="language"
                value={option.code}
                checked={ui.language === option.code}
                onChange={() => voice.setLanguage(option.code)}
                className="sr-only"
              />
              <span>
                <span className="block font-semibold" lang={option.code}>{option.native}</span>
                <span className="block text-sm">{option.english}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section
        role="tabpanel"
        id="panel-speak"
        aria-labelledby="tab-speak"
        hidden={tab !== 'speak'}
        aria-busy={lists === null}
        className="flex flex-col gap-6"
      >
        <section aria-label={strings.totalOutstanding} className="border-b-2 border-[#1F5F3F]/15 pb-4">
          <p className="text-base font-semibold text-[#1F5F3F]">{strings.totalOutstanding}</p>
          {lists === null ? (
            <p className="mt-1 text-lg">{strings.loading}</p>
          ) : totalOutstandingPaise !== null ? (
            <p className="mt-1 text-4xl font-bold tabular-nums text-[#1F5F3F]">{formatPaise(totalOutstandingPaise)}</p>
          ) : (
            <ListError strings={strings} onRetry={refreshLedger} />
          )}
        </section>

        <section aria-label="Voice control" className="flex flex-col items-center gap-3">
          <div className="relative flex items-center justify-center">
            {ui.phase === 'listening' && (
              <span aria-hidden="true" className="absolute inline-flex h-40 w-40 rounded-full bg-[#1F5F3F]/20 motion-safe:animate-ping" />
            )}
            <button
              ref={primaryRef}
              type="button"
              aria-disabled={primary.ariaDisabled}
              aria-label={primary.label}
              data-listening={ui.phase === 'listening'}
              onClick={primary.ariaDisabled ? undefined : primary.onPress}
              className="relative flex h-36 w-36 min-h-12 flex-col items-center justify-center gap-2 rounded-full bg-[#1F5F3F] px-3 text-center text-base font-semibold text-[#FAF6EE] aria-disabled:opacity-70 data-[listening=true]:ring-4 data-[listening=true]:ring-[#1F5F3F]/40"
            >
              <MicIcon />
              <span>{primary.label}</span>
            </button>
          </div>
          <p className="text-center text-base">{helperText(ui)}</p>
          {sessionLive && (
            <button
              type="button"
              onClick={voice.end}
              disabled={ui.phase === 'processing'}
              className="min-h-12 rounded-lg border-2 border-[#1F5F3F] px-4 text-base font-semibold disabled:opacity-60"
            >
              End conversation
            </button>
          )}
        </section>

        <div role="status" aria-live="polite" className="flex flex-col gap-1 rounded-lg bg-white/70 px-3 py-2">
          <p className="text-lg font-semibold">{statusLabel(ui)}</p>
          {ui.notice && <p className="text-base">{ui.notice}</p>}
        </div>

        {ui.fault && (
          <div role="alert" className="flex flex-col gap-3 rounded-lg border-2 border-[#8A2B2B] bg-white px-3 py-3 text-[#8A2B2B]">
            <p className="text-base font-semibold">{ui.fault.message}</p>
            {ui.fault.action === 'retry' && (
              <button type="button" onClick={voice.retry} className="min-h-12 rounded-lg bg-[#8A2B2B] px-4 text-base font-semibold text-white">
                Try again
              </button>
            )}
            {ui.fault.action === 'new' && (
              <button type="button" onClick={voice.newConversation} className="min-h-12 rounded-lg bg-[#8A2B2B] px-4 text-base font-semibold text-white">
                Start a new conversation
              </button>
            )}
          </div>
        )}

        {ui.transcript && (
          <p className="break-words text-base">
            <span className="font-semibold">You said: </span>
            <span lang={ui.language}>{ui.transcript}</span>
          </p>
        )}

        {ui.reply && (
          <section aria-live="polite" aria-label="Assistant reply" className="rounded-lg bg-white px-3 py-3">
            <p lang={ui.reply.language} className="break-words text-lg">{ui.reply.text}</p>
          </section>
        )}

        {ui.committedTransactionId && (
          <section aria-labelledby="saved-heading" className="rounded-lg border-2 border-[#1F5F3F] bg-white px-3 py-3">
            <h2 id="saved-heading" className="text-lg font-bold">Saved</h2>
            <p className="text-base">The transaction is recorded in your ledger.</p>
          </section>
        )}

        {ui.balance && (
          <p className="break-words text-lg font-semibold" aria-label="Balance">{balanceText(ui.balance)}</p>
        )}

        {sessionLive && (
          <form onSubmit={onSubmitTyped} className="flex flex-col gap-2">
            <label htmlFor="typed-input" className="text-base font-semibold">Type instead</label>
            <div className="flex gap-2">
              <input
                id="typed-input"
                type="text"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                maxLength={MAX_TRANSCRIPT_CHARS}
                lang={ui.language}
                autoComplete="off"
                enterKeyHint="send"
                disabled={busy}
                className="min-h-12 min-w-0 flex-1 rounded-lg border-2 border-[#1F5F3F] bg-white px-3 text-base disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy || typed.trim().length === 0}
                className="min-h-12 shrink-0 rounded-lg bg-[#1F5F3F] px-4 text-base font-semibold text-[#FAF6EE] disabled:opacity-60"
              >
                Send
              </button>
            </div>
          </form>
        )}

        <section aria-label={strings.trySaying} className="rounded-lg bg-white px-3 py-3">
          <h2 className="text-base font-semibold text-[#1F5F3F]">{strings.trySaying}</h2>
          <p lang={ui.language} className="mt-1 break-words text-lg">“{strings.example}”</p>
        </section>

        <section aria-label={strings.recentTransactions}>
          <h2 className="text-base font-semibold text-[#1F5F3F]">{strings.recentTransactions}</h2>
          {lists === null ? (
            <p className="mt-2 text-base">{strings.loading}</p>
          ) : recent === null ? (
            <ListError strings={strings} onRetry={refreshLedger} />
          ) : recent.length === 0 ? (
            <p className="mt-2 text-base">{strings.emptyTransactions}</p>
          ) : (
            <TransactionList rows={recent} strings={strings} language={ui.language} />
          )}
        </section>
      </section>

      <section
        role="tabpanel"
        id="panel-ledger"
        aria-labelledby="tab-ledger"
        hidden={tab !== 'ledger'}
        aria-busy={lists === null}
        aria-label={strings.ledgerTitle}
      >
        <h2 className="text-xl font-bold text-[#1F5F3F]">{strings.ledgerTitle}</h2>
        {lists === null ? (
          <p className="mt-3 text-base">{strings.loading}</p>
        ) : lists.transactions.ok === false ? (
          <ListError strings={strings} onRetry={refreshLedger} />
        ) : lists.transactions.rows.length === 0 ? (
          <p className="mt-3 text-base">{strings.emptyTransactions}</p>
        ) : (
          <TransactionList rows={lists.transactions.rows} strings={strings} language={ui.language} />
        )}
      </section>

      <section
        role="tabpanel"
        id="panel-customers"
        aria-labelledby="tab-customers"
        hidden={tab !== 'customers'}
        aria-busy={lists === null}
        aria-label={strings.customersTitle}
      >
        <h2 className="text-xl font-bold text-[#1F5F3F]">{strings.customersTitle}</h2>
        {lists === null ? (
          <p className="mt-3 text-base">{strings.loading}</p>
        ) : lists.customers.ok === false ? (
          <ListError strings={strings} onRetry={refreshLedger} />
        ) : lists.customers.rows.length === 0 ? (
          <p className="mt-3 text-base">{strings.emptyCustomers}</p>
        ) : (
          <ul className="mt-2 divide-y divide-[#1F5F3F]/15">
            {lists.customers.rows.map((customer) => (
              <li key={customer.id} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-lg">
                  {customer.name}
                  {customer.alias && <span className="block text-sm text-[#153B27]/75">({customer.alias})</span>}
                </span>
                <span className="shrink-0 text-right text-lg font-semibold tabular-nums">
                  {customer.balancePaise < 0
                    ? `${formatPaise(-customer.balancePaise)} ${strings.advance}`
                    : formatPaise(customer.balancePaise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav
        role="tablist"
        aria-label={strings.tabsLabel}
        className="sticky bottom-0 z-10 -mx-4 mt-auto flex gap-2 border-t-2 border-[#1F5F3F]/15 bg-[#FAF6EE]/95 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {VIEW_TABS.map((view, index) => {
          const selected = tab === view;
          return (
            <button
              key={view}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`tab-${view}`}
              aria-selected={selected}
              aria-controls={`panel-${view}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(view)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={`flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-base font-semibold ${
                selected ? 'bg-[#1F5F3F] text-[#FAF6EE]' : 'bg-white text-[#1F5F3F] ring-1 ring-[#1F5F3F]/30'
              }`}
            >
              {view === 'speak' ? <MicIcon size={24} /> : view === 'ledger' ? <LedgerIcon /> : <CustomersIcon />}
              <span>{tabLabels[view]}</span>
            </button>
          );
        })}
      </nav>
    </main>
  );
}

function ListError({ strings, onRetry }: { strings: UiStrings; onRetry: () => void }) {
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

function TransactionList({ rows, strings, language }: { rows: TransactionRow[]; strings: UiStrings; language: Language }) {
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

/** Integer paise only: formatting never divides into float rupees. */
function formatPaise(paise: number): string {
  try {
    return formatRupees(paise);
  } catch {
    return '₹—';
  }
}

function formatTimestamp(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function isBusy(phase: VoiceUi['phase']): boolean {
  return phase === 'requesting-mic' || phase === 'processing' || phase === 'speaking';
}

function statusLabel(ui: VoiceUi): string {
  switch (ui.phase) {
    case 'requesting-mic': return 'Requesting microphone';
    case 'processing': return 'Processing';
    case 'speaking': return 'Speaking';
    case 'saved': return 'Saved';
    case 'error': return 'Error';
    case 'listening': return ui.awaitingAnswer ? 'Needs your answer' : 'Listening';
    case 'idle': return ui.awaitingAnswer && ui.hasSession && !ui.closed ? 'Needs your answer' : 'Idle';
  }
}

function helperText(ui: VoiceUi): string {
  if (ui.closed) return 'This conversation is finished. Start a new one to record more.';
  if (!ui.hasSession) return 'Choose a language, then tap the microphone to start.';
  switch (ui.phase) {
    case 'listening': return 'Speak, then tap Done speaking.';
    case 'processing': return 'Working on that.';
    case 'speaking': return 'Playing the reply.';
    case 'requesting-mic': return 'Waiting for microphone permission.';
    default: return ui.micBlocked ? 'Type below, or allow the microphone and try again.' : 'Tap the microphone to speak, or type below.';
  }
}

type PrimaryControl = { label: string; ariaDisabled: boolean; onPress: () => void };

function primaryControl(voice: ReturnType<typeof useVoiceSession>, ui: VoiceUi): PrimaryControl {
  const ignore = () => undefined;
  if (ui.closed) return { label: 'Start a new conversation', ariaDisabled: ui.phase === 'processing', onPress: voice.newConversation };
  if (!ui.hasSession) {
    const starting = ui.phase === 'requesting-mic';
    return { label: 'Tap to start', ariaDisabled: starting, onPress: starting ? ignore : () => voice.start(ui.language) };
  }
  switch (ui.phase) {
    case 'requesting-mic': return { label: 'Requesting microphone', ariaDisabled: true, onPress: ignore };
    case 'listening': return { label: 'Done speaking', ariaDisabled: false, onPress: voice.finishSpeaking };
    case 'processing': return { label: 'Processing', ariaDisabled: true, onPress: ignore };
    case 'speaking': return { label: 'Speaking', ariaDisabled: true, onPress: ignore };
    default: return { label: ui.micBlocked ? 'Try microphone again' : 'Tap to speak', ariaDisabled: false, onPress: voice.enableMicrophone };
  }
}

const balanceFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

function balanceText(balance: { customerName: string; amountPaise: number }): string {
  const amount = balanceFormatter.format(Math.abs(balance.amountPaise) / 100);
  if (balance.amountPaise > 0) return `${balance.customerName} owes ${amount}`;
  if (balance.amountPaise < 0) return `${balance.customerName} has ${amount} advance`;
  return `${balance.customerName} balance is ${amount}`;
}

function MicIcon({ size = 32 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function LedgerIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4h16M4 9h16M4 14h10M4 19h7" />
    </svg>
  );
}

function CustomersIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5M16 5.5a3.5 3.5 0 0 1 0 6.5M17.5 15.2c2 .7 3.5 2.2 3.5 4.8" />
    </svg>
  );
}
