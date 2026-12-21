'use client';

import { type FormEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MAX_TRANSCRIPT_CHARS, useVoiceSession } from '@/hooks/use-voice-session';
import { type LedgerLists, fetchLedger } from '@/lib/api/ledger-api';
import { createFakeAdapters } from '@/lib/audio/fakes';
import type { Language, VoiceAdapters } from '@/lib/audio/types';
import { ConfirmationCard } from './confirmation-card';
import {
  CheckIcon,
  CloseIcon,
  KeyboardIcon,
  LedgerIcon,
  MicIcon,
  SendIcon,
  SpeakerIcon,
  StopIcon,
} from './icons';
import { LedgerPanel } from './ledger-panel';
import { LedgerSheet } from './ledger-sheet';
import { TransactionList } from './list-components';
import { uiStrings } from './strings';
import {
  balanceText,
  formatPaise,
  getValidDraft,
  helperText,
  isBusy,
  primaryControl,
  statusLabel,
} from './view-helpers';
import { type LevelSubscriber, scaleLevel, VoiceWaveform } from './voice-waveform';

const LANGUAGES: { code: Language; short: string; native: string; english: string }[] = [
  { code: 'hi-IN', short: 'हिन्दी', native: 'हिन्दी', english: 'Hindi' },
  { code: 'te-IN', short: 'తెలుగు', native: 'తెలుగు', english: 'Telugu' },
  { code: 'en-IN', short: 'EN', native: 'English', english: 'English (India)' },
];

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeDesktop(callback: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => false);
}

/** Scripted fakes keep the page usable in dev and tests without a microphone or speech provider. */
const defaultAdapters = createFakeAdapters();

function statusDotClass(phase: ReturnType<typeof useVoiceSession>['ui']['phase'], awaitingAnswer: boolean): string {
  switch (phase) {
    case 'listening':
    case 'requesting-mic':
    case 'speaking':
      return 'bg-[#FFB000]';
    case 'saved':
      return 'bg-[#3DD68C]';
    case 'error':
      return 'bg-[#FF6B6E]';
    case 'processing':
      return 'bg-[#F5F5F4]';
    case 'idle':
      return awaitingAnswer ? 'bg-[#FFB000]' : 'bg-[#A1A1AA]';
  }
}

export function VoiceScreen({ adapters = defaultAdapters }: { adapters?: VoiceAdapters }) {
  const voice = useVoiceSession(adapters);
  const { ui } = voice;
  const strings = uiStrings(ui.language);
  const subscribeLevel = (voice as { subscribeLevel?: LevelSubscriber }).subscribeLevel;
  const isDesktop = useIsDesktop();

  const [typed, setTyped] = useState('');
  const [typingOpen, setTypingOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lists, setLists] = useState<LedgerLists | null>(null);

  const primaryRef = useRef<HTMLButtonElement>(null);
  const ledgerButtonRef = useRef<HTMLButtonElement>(null);
  const typedInputRef = useRef<HTMLInputElement>(null);
  const micRingRef = useRef<HTMLSpanElement>(null);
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

  // Starting a session issues the workspace cookie, so lists requested earlier can only succeed afterwards.
  const hadSession = useRef(false);
  useEffect(() => {
    if (ui.hasSession && !hadSession.current) refreshLedger();
    hadSession.current = ui.hasSession;
  }, [ui.hasSession, refreshLedger]);

  // Refresh ledger silently after a verified commit without flashing skeletons over existing rows.
  useEffect(() => {
    const committed = ui.committedTransactionId;
    if (committed && committed !== lastCommitted.current) {
      lastCommitted.current = committed;
      refreshLedger();
    }
  }, [ui.committedTransactionId, refreshLedger]);

  const sessionLive = ui.hasSession && !ui.closed;
  const showTyping = typingOpen && sessionLive;

  useEffect(() => {
    if (showTyping) {
      typedInputRef.current?.focus();
    }
  }, [showTyping]);

  // Drive the mic halo directly from the level stream so speaking animates without re-renders.
  useEffect(() => {
    const ring = micRingRef.current;
    if (!ring) return;

    const apply = (raw: number) => {
      ring.style.setProperty('--mic-level', scaleLevel(raw).toFixed(3));
    };

    if (ui.phase !== 'listening') {
      apply(0);
      return;
    }

    if (typeof subscribeLevel !== 'function') return;

    let unsubscribe: unknown;
    try {
      unsubscribe = subscribeLevel(apply);
    } catch {
      apply(0);
      return;
    }

    return () => {
      apply(0);
      if (typeof unsubscribe === 'function') {
        try {
          unsubscribe();
        } catch {
          // Ignore teardown errors from an external level source.
        }
      }
    };
  }, [ui.phase, subscribeLevel]);

  // Keep focus on the primary control after a turn, without pulling it out of the ledger sheet or typed input.
  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = ui.phase;
    if (sheetOpen || was === ui.phase) return;
    if (document.activeElement === typedInputRef.current) return;
    const returned = was === 'processing' || was === 'speaking' || was === 'requesting-mic';
    const lost = !document.activeElement || document.activeElement === document.body;
    if ((returned && !isBusy(ui.phase)) || lost) primaryRef.current?.focus();
  }, [ui.phase, sheetOpen]);

  const busy = isBusy(ui.phase);
  const primary = primaryControl(voice, ui, strings);
  const customers = lists?.customers.ok === true ? lists.customers.rows : undefined;
  const totalOutstandingPaise = customers
    ? customers.reduce((sum, customer) => (customer.balancePaise > 0 ? sum + customer.balancePaise : sum), 0)
    : null;
  const owingCount = customers
    ? customers.reduce((count, customer) => (customer.balancePaise > 0 ? count + 1 : count), 0)
    : null;
  const recentThree = lists?.transactions.ok === true ? lists.transactions.rows.slice(0, 3) : [];
  const draft = getValidDraft(ui);

  function onSubmitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    setTypingOpen(false);
    primaryRef.current?.focus();
    void voice.submitText(text);
  }

  function handleEnd() {
    setTypingOpen(false);
    setTyped('');
    voice.end();
  }

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
  }, [setSheetOpen]);

  const isListening = ui.phase === 'listening';
  const isProcessing = ui.phase === 'processing';
  const isRequestingMic = ui.phase === 'requesting-mic';
  const isSpeaking = ui.phase === 'speaking';
  const isSaved = ui.phase === 'saved';
  const isError = ui.phase === 'error';

  const micCircleClass = isListening
    ? 'bg-[#FFB000] text-[#000000]'
    : isSpeaking
      ? 'border-2 border-[#FFB000] bg-[#161619] text-[#FFB000]'
      : isProcessing
        ? 'border border-white/[0.12] bg-[#161619] text-[#F5F5F4]'
        : isRequestingMic
          ? 'border-2 border-[#FFB000]/70 bg-[#161619] text-[#FFB000]'
          : isSaved
            ? 'border-2 border-[#3DD68C] bg-[#0D0D0F] text-[#3DD68C]'
            : isError
              ? 'border-2 border-[#FF6B6E]/75 bg-[#161619] text-[#FF6B6E]'
              : 'bg-[#FFB000] text-[#000000]';

  const hasConversationContent = Boolean(
    ui.transcript || ui.reply || draft || ui.fault || ui.committedTransactionId || ui.balance,
  );

  return (
    <main className="relative flex h-dvh max-h-dvh w-full overflow-hidden bg-[#000000] text-[#F5F5F4]">
      {/* Voice stage pane: full width on mobile, capped left column on desktop */}
      <div
        className={`relative mx-auto flex h-dvh w-full min-w-0 flex-col overflow-hidden ${
          isDesktop ? 'mx-0 max-w-[35rem] shrink-0 border-r border-white/[0.09]' : 'max-w-md'
        }`}
      >
        {/* Zone 1: Wordmark, segmented language control, and (mobile only) total outstanding */}
        <header
          className={`shrink-0 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] ${
            isDesktop ? 'border-b border-white/[0.09] px-6 pb-4' : 'pb-3'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h1 className="shrink-0 text-xl font-bold tracking-tight text-[#F5F5F4]">BoloKhata</h1>

            <fieldset disabled={sessionLive} className="min-w-0 disabled:opacity-55">
              <legend className="sr-only">{strings.languageLabel}</legend>
              <div className="flex items-center gap-0.5 rounded-full border border-white/[0.09] bg-[#0D0D0F] p-1">
                {LANGUAGES.map((option) => {
                  const checked = ui.language === option.code;
                  return (
                    <label
                      key={option.code}
                      className={`flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                        checked
                          ? 'bg-[#161619] text-[#F5F5F4] ring-1 ring-white/[0.12]'
                          : 'text-[#A1A1AA] hover:text-[#F5F5F4]'
                      } has-[:disabled]:cursor-not-allowed`}
                    >
                      <input
                        type="radio"
                        name="language"
                        value={option.code}
                        checked={checked}
                        onChange={() => voice.setLanguage(option.code)}
                        className="sr-only"
                      />
                      <span lang={option.code}>{option.short}</span>
                      <span className="sr-only"> {option.english}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {!isDesktop && (
            <section
              aria-label={strings.totalOutstanding}
              aria-busy={lists === null}
              className="mt-4 flex flex-col gap-1 border-b border-white/[0.09] pb-4"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs text-[#A1A1AA]">{strings.totalOutstanding}</p>
                {owingCount !== null && (
                  <p className="shrink-0 text-xs text-[#A1A1AA]">{strings.customersOwing(owingCount)}</p>
                )}
              </div>
              {lists === null ? (
                <div className="flex min-h-10 items-center">
                  <span className="sr-only">{strings.loading}</span>
                  <span aria-hidden="true" className="block h-8 w-36 rounded-lg bg-white/[0.08] motion-safe:animate-pulse" />
                </div>
              ) : totalOutstandingPaise !== null ? (
                <p className="text-4xl font-bold leading-none tracking-tight tabular-nums text-[#F5F5F4]">
                  {formatPaise(totalOutstandingPaise)}
                </p>
              ) : (
                <div className="flex min-h-12 items-center">
                  <button
                    type="button"
                    onClick={refreshLedger}
                    className="min-h-12 rounded-xl border border-[#FF6B6E]/50 px-3 text-sm font-semibold text-[#FF6B6E]"
                  >
                    {strings.retry}
                  </button>
                </div>
              )}
            </section>
          )}
        </header>

        {/* Zone 2: Stable status strip + scrolling middle conversation stage */}
        <div className={`relative flex min-h-0 flex-1 flex-col ${isDesktop ? 'px-6' : 'px-4'}`}>
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-14 shrink-0 flex-col justify-center gap-0.5 py-2"
          >
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(ui.phase, ui.awaitingAnswer)}`}
              />
              <p className="text-sm font-medium text-[#F5F5F4]">{statusLabel(ui, strings)}</p>
            </div>
            <p className="truncate text-xs text-[#A1A1AA]">
              {ui.notice ?? helperText(ui, strings)}
            </p>
          </div>

          <div className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto pb-3">
            {!hasConversationContent ? (
              <div className="flex flex-1 flex-col justify-between gap-6 py-2">
                <section aria-label={strings.trySaying} className="pt-1">
                  <p className="text-xs text-[#A1A1AA]">{strings.trySaying}</p>
                  <ul className="mt-2.5 space-y-2">
                    {strings.examples.map((phrase, index) => (
                      <li
                        key={phrase}
                        lang={ui.language}
                        className={`rounded-2xl border border-white/[0.09] bg-[#0D0D0F] px-3.5 py-2.5 leading-snug ${
                          index === 0 ? 'text-base font-medium text-[#F5F5F4]' : 'text-sm text-[#A1A1AA]'
                        }`}
                      >
                        “{phrase}”
                      </li>
                    ))}
                  </ul>
                </section>

                {!isDesktop && recentThree.length > 0 && (
                  <section aria-label={strings.recentTransactions} className="border-t border-white/[0.09] pt-3">
                    <p className="mb-1 text-xs text-[#A1A1AA]">{strings.recentTransactions}</p>
                    <TransactionList
                      rows={recentThree}
                      customers={customers}
                      strings={strings}
                      language={ui.language}
                      compact
                    />
                  </section>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-center gap-4 py-2">
                {ui.transcript && (
                  <p className="break-words text-sm leading-relaxed text-[#A1A1AA]">
                    <span className="font-medium text-[#A1A1AA]">{strings.youSaid}: </span>
                    <span lang={ui.language}>{ui.transcript}</span>
                  </p>
                )}

                {ui.reply && (
                  <section aria-live="polite" aria-label={strings.assistantReplyLabel}>
                    <p lang={ui.reply.language} className={`break-words font-medium leading-snug text-[#F5F5F4] ${draft ? 'text-base' : 'text-2xl'}`}>
                      {ui.reply.text}
                    </p>
                  </section>
                )}

                {!ui.fault && !ui.committedTransactionId && draft && (
                  <ConfirmationCard draft={draft} strings={strings} />
                )}

                {ui.fault && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 rounded-2xl border border-[#FF6B6E]/45 bg-[#0D0D0F] p-4"
                  >
                    <p className="text-sm font-medium text-[#FF6B6E]">{ui.fault.message}</p>
                    {ui.fault.action === 'retry' && (
                      <button
                        type="button"
                        onClick={voice.retry}
                        className="min-h-12 w-full rounded-xl bg-[#FF6B6E] px-4 text-sm font-semibold text-[#000000] hover:opacity-90"
                      >
                        {strings.retry}
                      </button>
                    )}
                    {ui.fault.action === 'new' && (
                      <button
                        type="button"
                        onClick={voice.newConversation}
                        className="min-h-12 w-full rounded-xl bg-[#FF6B6E] px-4 text-sm font-semibold text-[#000000] hover:opacity-90"
                      >
                        {strings.primaryStartNew}
                      </button>
                    )}
                  </div>
                )}

                {!ui.fault && ui.committedTransactionId && (
                  <section
                    aria-labelledby="saved-heading"
                    className="flex items-start gap-3 rounded-2xl border border-[#3DD68C]/35 bg-[#0D0D0F] p-4"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3DD68C] text-[#000000]"
                    >
                      <CheckIcon size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 id="saved-heading" className="text-base font-semibold text-[#3DD68C]">
                        {strings.savedHeading}
                      </h2>
                      <p className="mt-0.5 text-sm text-[#A1A1AA]">{strings.savedBody}</p>
                      {ui.balance && (
                        <p
                          className="mt-2 break-words border-t border-white/[0.09] pt-2 text-base font-semibold tabular-nums text-[#F5F5F4]"
                          aria-label={strings.balanceLabel}
                        >
                          {balanceText(ui.balance, strings)}
                        </p>
                      )}
                    </div>
                  </section>
                )}

                {!ui.fault && !ui.committedTransactionId && !draft && ui.balance && (
                  <div className="rounded-2xl border border-white/[0.09] bg-[#0D0D0F] px-4 py-3">
                    <p
                      className="break-words text-lg font-semibold tabular-nums text-[#F5F5F4]"
                      aria-label={strings.balanceLabel}
                    >
                      {balanceText(ui.balance, strings)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Typed input drawer anchored over the bottom of the middle stage */}
          {showTyping && (
            <form
              onSubmit={onSubmitTyped}
              className="absolute inset-x-3 bottom-2 z-20 flex flex-col gap-2 rounded-2xl border border-white/[0.12] bg-[#0D0D0F] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="typed-input" className="text-sm font-medium text-[#F5F5F4]">
                  {strings.typeInstead}
                </label>
                <button
                  type="button"
                  onClick={() => setTypingOpen(false)}
                  aria-label={strings.closeTyping}
                  className="flex h-12 w-12 items-center justify-center rounded-full text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#F5F5F4]"
                >
                  <CloseIcon size={18} />
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  ref={typedInputRef}
                  id="typed-input"
                  type="text"
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  maxLength={MAX_TRANSCRIPT_CHARS}
                  lang={ui.language}
                  placeholder={strings.typedPlaceholder}
                  autoComplete="off"
                  enterKeyHint="send"
                  disabled={busy}
                  className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-[#161619] px-3 text-base text-[#F5F5F4] placeholder:text-[#A1A1AA]/70 disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={busy || typed.trim().length === 0}
                  className="flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FFB000] px-4 text-sm font-semibold text-[#000000] disabled:opacity-45"
                >
                  <SendIcon size={16} />
                  <span>{strings.send}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Zone 3: Bottom dock with waveform, centered 80px mic, round utility buttons, and quiet End */}
        <footer
          className={`shrink-0 border-t border-white/[0.09] bg-[#000000] pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] ${
            isDesktop ? 'px-6' : 'px-4'
          }`}
        >
          <VoiceWaveform
            phase={ui.phase}
            awaitingAnswer={ui.awaitingAnswer}
            subscribeLevel={subscribeLevel}
          />

          <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {/* Left utility slot: Ledger button (mobile only) */}
            <div className="flex justify-center">
              {!isDesktop && (
                <button
                  ref={ledgerButtonRef}
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={sheetOpen}
                  className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F4]"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/[0.09] bg-[#161619] text-[#F5F5F4]"
                  >
                    <LedgerIcon size={20} />
                  </span>
                  <span className="truncate">{strings.openLedger}</span>
                </button>
              )}
            </div>

            {/* Center primary 80px mic button */}
            <section aria-label={strings.voiceControlLabel} className="flex flex-col items-center">
              <button
                ref={primaryRef}
                type="button"
                aria-disabled={primary.ariaDisabled}
                aria-label={primary.label}
                data-listening={isListening}
                onClick={primary.ariaDisabled ? undefined : primary.onPress}
                className="flex flex-col items-center gap-2 rounded-2xl px-2 py-1"
              >
                <span className="relative flex h-20 w-20 items-center justify-center">
                  {/* Level-driven halo during listening */}
                  {isListening && (
                    <span
                      ref={micRingRef}
                      aria-hidden="true"
                      className="mic-level-ring pointer-events-none absolute inset-0 rounded-full bg-[#FFB000]"
                    />
                  )}
                  {/* Pulsing ring when speaking or requesting mic */}
                  {(isSpeaking || isRequestingMic) && (
                    <span
                      aria-hidden="true"
                      className="mic-pulse-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#FFB000]"
                    />
                  )}
                  {/* Spinner ring when processing */}
                  {isProcessing && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/[0.12] border-t-[#FFB000] motion-safe:animate-spin"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={`relative flex h-20 w-20 items-center justify-center rounded-full transition-colors ${micCircleClass}`}
                  >
                    {isListening ? (
                      <StopIcon size={28} />
                    ) : isSpeaking && !ui.closed ? (
                      <SpeakerIcon size={30} />
                    ) : (
                      <MicIcon size={32} />
                    )}
                  </span>
                </span>
                <span className="min-h-5 max-w-[12rem] text-center text-xs font-medium leading-snug text-[#F5F5F4]">
                  {primary.label}
                </span>
              </button>
            </section>

            {/* Right utility slot: Keyboard button when session is live */}
            <div className="flex justify-center">
              {sessionLive && (
                <button
                  type="button"
                  onClick={() => setTypingOpen((prev) => !prev)}
                  aria-label={strings.typeInstead}
                  aria-expanded={showTyping}
                  className="flex min-h-12 min-w-12 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F4]"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                      showTyping
                        ? 'border-[#FFB000] bg-[#FFB000] text-[#000000]'
                        : 'border-white/[0.09] bg-[#161619] text-[#F5F5F4]'
                    }`}
                  >
                    <KeyboardIcon size={20} />
                  </span>
                  <span className="truncate">{strings.typeShort}</span>
                </button>
              )}
            </div>
          </div>

          {/* Quiet End button reserved slot (shown only during a live conversation) */}
          <div className="flex min-h-12 items-center justify-center">
            {sessionLive && (
              <button
                type="button"
                onClick={handleEnd}
                disabled={isProcessing}
                aria-label={strings.endConversation}
                className="min-h-12 rounded-full px-4 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#FF6B6E] disabled:opacity-45"
              >
                {strings.endShort}
              </button>
            )}
          </div>
        </footer>
      </div>

      {/* Persistent desktop ledger pane; mobile uses LedgerSheet instead (no duplicate accessible content) */}
      {isDesktop ? (
        <LedgerPanel
          lists={lists}
          strings={strings}
          language={ui.language}
          onRetry={refreshLedger}
          totalOutstandingPaise={totalOutstandingPaise}
          owingCount={owingCount}
        />
      ) : (
        <LedgerSheet
          open={sheetOpen}
          onClose={closeSheet}
          returnFocusRef={ledgerButtonRef}
          lists={lists}
          strings={strings}
          language={ui.language}
          onRetry={refreshLedger}
        />
      )}
    </main>
  );
}
