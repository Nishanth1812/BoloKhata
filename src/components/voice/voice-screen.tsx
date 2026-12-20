'use client';

import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { MAX_TRANSCRIPT_CHARS, useVoiceSession } from '@/hooks/use-voice-session';
import { type LedgerLists, fetchLedger } from '@/lib/api/ledger-api';
import { createFakeAdapters } from '@/lib/audio/fakes';
import type { Language, VoiceAdapters } from '@/lib/audio/types';
import { CheckIcon, CloseIcon, EndIcon, KeyboardIcon, LedgerIcon, MicIcon, SendIcon, StopIcon } from './icons';
import { LedgerSheet } from './ledger-sheet';
import { uiStrings } from './strings';
import { balanceText, formatPaise, helperText, isBusy, primaryControl, statusLabel } from './view-helpers';
import { type LevelSubscriber, VoiceWaveform } from './voice-waveform';

const LANGUAGES: { code: Language; short: string; native: string; english: string }[] = [
  { code: 'hi-IN', short: 'हिन्दी', native: 'हिन्दी', english: 'Hindi' },
  { code: 'te-IN', short: 'తెలుగు', native: 'తెలుగు', english: 'Telugu' },
  { code: 'en-IN', short: 'EN', native: 'English', english: 'English (India)' },
];

/** Scripted fakes keep the page usable in dev and tests without a microphone or speech provider. */
const defaultAdapters = createFakeAdapters();

function statusDotClass(phase: ReturnType<typeof useVoiceSession>['ui']['phase'], awaitingAnswer: boolean): string {
  switch (phase) {
    case 'listening':
    case 'requesting-mic':
      return 'bg-[#FFB000]';
    case 'speaking':
    case 'saved':
      return 'bg-[#4CC38A]';
    case 'error':
      return 'bg-[#E5484D]';
    case 'processing':
      return 'bg-[#F3F0E8]';
    case 'idle':
      return awaitingAnswer ? 'bg-[#FFB000]' : 'bg-[#7A8AB0]';
  }
}

export function VoiceScreen({ adapters = defaultAdapters }: { adapters?: VoiceAdapters }) {
  const voice = useVoiceSession(adapters);
  const { ui } = voice;
  const strings = uiStrings(ui.language);
  const subscribeLevel = (voice as { subscribeLevel?: LevelSubscriber }).subscribeLevel;

  const [typed, setTyped] = useState('');
  const [typingOpen, setTypingOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lists, setLists] = useState<LedgerLists | null>(null);

  const primaryRef = useRef<HTMLButtonElement>(null);
  const ledgerButtonRef = useRef<HTMLButtonElement>(null);
  const typedInputRef = useRef<HTMLInputElement>(null);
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
  const totalOutstandingPaise =
    lists?.customers.ok === true
      ? lists.customers.rows.reduce((sum, customer) => (customer.balancePaise > 0 ? sum + customer.balancePaise : sum), 0)
      : null;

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
  const isSpeaking = ui.phase === 'speaking';
  const isSaved = ui.phase === 'saved';

  const micCircleClass = isListening
    ? 'bg-[#FFB000] text-[#101A33] ring-4 ring-[#FFB000]/30'
    : isSpeaking || isSaved
      ? 'bg-[#4CC38A] text-[#101A33]'
      : busy
        ? 'bg-[#1A2748] text-[#F3F0E8] border-2 border-[#FFB000]/60'
        : 'bg-[#FFB000] text-[#101A33]';

  const hasCaptionContent = Boolean(ui.transcript || ui.reply);

  return (
    <main className="relative mx-auto flex h-dvh max-h-dvh w-full max-w-md flex-col overflow-hidden bg-[#101A33] text-[#F3F0E8]">
      {/* Zone 1: Stable top header with wordmark, compact language switch, and total outstanding */}
      <header className="shrink-0 border-b border-[#F3F0E8]/12 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="shrink-0 text-2xl font-bold tracking-tight text-[#F3F0E8]">BoloKhata</h1>

          <fieldset disabled={sessionLive} className="min-w-0 disabled:opacity-65">
            <legend className="sr-only">{strings.languageLabel}</legend>
            <div className="flex items-center gap-1 rounded-xl bg-[#1A2748] p-1">
              {LANGUAGES.map((option) => {
                const checked = ui.language === option.code;
                return (
                  <label
                    key={option.code}
                    className={`flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-lg px-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                      checked
                        ? 'bg-[#F3F0E8] text-[#101A33]'
                        : 'text-[#B8C2D8] hover:text-[#F3F0E8]'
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

        <section
          aria-label={strings.totalOutstanding}
          aria-busy={lists === null}
          className="mt-2.5 flex min-h-12 items-center justify-between gap-3 rounded-xl bg-[#1A2748] px-3.5 py-2"
        >
          <p className="text-sm text-[#B8C2D8]">{strings.totalOutstanding}</p>
          {lists === null ? (
            <div className="flex items-center">
              <span className="sr-only">{strings.loading}</span>
              <span aria-hidden="true" className="block h-7 w-28 rounded-md bg-[#F3F0E8]/12 motion-safe:animate-pulse" />
            </div>
          ) : totalOutstandingPaise !== null ? (
            <p className="shrink-0 text-3xl font-bold leading-none tabular-nums text-[#F3F0E8]">
              {formatPaise(totalOutstandingPaise)}
            </p>
          ) : (
            <button
              type="button"
              onClick={refreshLedger}
              className="min-h-12 shrink-0 rounded-lg border border-[#E5484D]/60 px-3 text-sm font-semibold text-[#FF9A9E]"
            >
              {strings.retry}
            </button>
          )}
        </section>
      </header>

      {/* Zone 2: Scrollable captions canvas with reserved status and receipt/fault slots */}
      <div className="relative flex min-h-0 flex-1 flex-col px-4">
        {/* Stable status strip */}
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-14 shrink-0 flex-col justify-center gap-0.5 py-2"
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusDotClass(ui.phase, ui.awaitingAnswer)}`} />
            <p className="text-sm font-semibold text-[#F3F0E8]">{statusLabel(ui, strings)}</p>
          </div>
          <p className="truncate text-sm text-[#B8C2D8]">
            {ui.notice ?? helperText(ui, strings)}
          </p>
        </div>

        {/* Scrolling caption & example stage */}
        <div className="scroll-quiet flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-2">
          {!hasCaptionContent ? (
            <section aria-label={strings.trySaying} className="py-4">
              <p className="text-sm text-[#B8C2D8]">{strings.trySaying}</p>
              <p lang={ui.language} className="mt-2 break-words text-2xl font-medium leading-snug text-[#F3F0E8]">
                “{strings.example}”
              </p>
            </section>
          ) : (
            <div className="flex flex-col gap-4 py-2">
              {ui.transcript && (
                <p className="break-words text-base leading-relaxed text-[#B8C2D8]">
                  <span className="font-semibold text-[#F3F0E8]/80">{strings.youSaid}: </span>
                  <span lang={ui.language}>{ui.transcript}</span>
                </p>
              )}

              {ui.reply && (
                <section aria-live="polite" aria-label={strings.assistantReplyLabel}>
                  <p lang={ui.reply.language} className="break-words text-2xl font-medium leading-snug text-[#F3F0E8]">
                    {ui.reply.text}
                  </p>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Reserved feedback slot so saved receipt, balance, and errors do not shift layout */}
        <div className="min-h-24 shrink-0 py-2">
          {ui.fault && (
            <div role="alert" className="flex flex-col gap-2.5 rounded-xl border border-[#E5484D] bg-[#1A2748] px-3.5 py-3">
              <p className="text-sm font-medium text-[#FF9A9E]">{ui.fault.message}</p>
              {ui.fault.action === 'retry' && (
                <button
                  type="button"
                  onClick={voice.retry}
                  className="min-h-12 w-full rounded-xl bg-[#B92D32] px-4 text-base font-semibold text-[#F3F0E8]"
                >
                  {strings.retry}
                </button>
              )}
              {ui.fault.action === 'new' && (
                <button
                  type="button"
                  onClick={voice.newConversation}
                  className="min-h-12 w-full rounded-xl bg-[#B92D32] px-4 text-base font-semibold text-[#F3F0E8]"
                >
                  {strings.primaryStartNew}
                </button>
              )}
            </div>
          )}

          {!ui.fault && ui.committedTransactionId && (
            <section
              aria-labelledby="saved-heading"
              className="flex items-start gap-3 rounded-xl border border-[#4CC38A]/70 bg-[#1A2748] px-3.5 py-3"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4CC38A] text-[#101A33]"
              >
                <CheckIcon size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="saved-heading" className="text-base font-bold text-[#4CC38A]">
                  {strings.savedHeading}
                </h2>
                <p className="text-sm text-[#F3F0E8]">{strings.savedBody}</p>
                {ui.balance && (
                  <p className="mt-1 break-words text-base font-semibold tabular-nums text-[#F3F0E8]" aria-label={strings.balanceLabel}>
                    {balanceText(ui.balance, strings)}
                  </p>
                )}
              </div>
            </section>
          )}

          {!ui.fault && !ui.committedTransactionId && ui.balance && (
            <div className="rounded-xl bg-[#1A2748] px-3.5 py-3">
              <p className="break-words text-lg font-semibold tabular-nums text-[#F3F0E8]" aria-label={strings.balanceLabel}>
                {balanceText(ui.balance, strings)}
              </p>
            </div>
          )}
        </div>

        {/* Collapsed typed input drawer anchored over bottom of middle zone so nothing jumps */}
        {showTyping && (
          <form
            onSubmit={onSubmitTyped}
            className="absolute inset-x-3 bottom-2 z-20 flex flex-col gap-2 rounded-2xl border border-[#F3F0E8]/20 bg-[#1A2748] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="typed-input" className="text-sm font-semibold text-[#F3F0E8]">
                {strings.typeInstead}
              </label>
              <button
                type="button"
                onClick={() => setTypingOpen(false)}
                aria-label={strings.closeTyping}
                className="flex h-12 w-12 items-center justify-center rounded-xl text-[#B8C2D8] hover:bg-[#F3F0E8]/10 hover:text-[#F3F0E8]"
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
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-[#F3F0E8]/25 bg-[#101A33] px-3 text-base text-[#F3F0E8] placeholder:text-[#B8C2D8]/60 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy || typed.trim().length === 0}
                className="flex min-h-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FFB000] px-4 text-base font-semibold text-[#101A33] disabled:opacity-50"
              >
                <SendIcon size={18} />
                <span>{strings.send}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Zone 3: Thumb-reach dock with live waveform, primary mic button, and utility actions */}
      <footer className="shrink-0 border-t border-[#F3F0E8]/12 bg-[#101A33] px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <VoiceWaveform
          phase={ui.phase}
          awaitingAnswer={ui.awaitingAnswer}
          subscribeLevel={subscribeLevel}
        />

        <section aria-label={strings.voiceControlLabel} className="mt-1 flex flex-col items-center">
          <button
            ref={primaryRef}
            type="button"
            aria-disabled={primary.ariaDisabled}
            aria-label={primary.label}
            data-listening={isListening}
            onClick={primary.ariaDisabled ? undefined : primary.onPress}
            className="group flex flex-col items-center gap-1.5 rounded-2xl px-4 py-1 aria-disabled:opacity-75"
          >
            <span
              aria-hidden="true"
              className={`flex h-20 w-20 items-center justify-center rounded-full transition-colors ${micCircleClass}`}
            >
              {isListening ? <StopIcon size={28} /> : <MicIcon size={32} />}
            </span>
            <span className="min-h-6 max-w-[16rem] text-center text-sm font-semibold leading-snug text-[#F3F0E8]">
              {primary.label}
            </span>
          </button>
        </section>

        <div className="mt-2 grid min-h-12 grid-cols-3 gap-2">
          <button
            ref={ledgerButtonRef}
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-[#1A2748] px-2 text-sm font-semibold text-[#F3F0E8] hover:bg-[#23335C]"
          >
            <LedgerIcon size={18} />
            <span className="truncate">{strings.openLedger}</span>
          </button>

          {sessionLive ? (
            <button
              type="button"
              onClick={() => setTypingOpen((prev) => !prev)}
              aria-label={strings.typeInstead}
              aria-expanded={showTyping}
              className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold transition-colors ${
                showTyping
                  ? 'bg-[#F3F0E8] text-[#101A33]'
                  : 'bg-[#1A2748] text-[#F3F0E8] hover:bg-[#23335C]'
              }`}
            >
              <KeyboardIcon size={18} />
              <span className="truncate">{strings.typeShort}</span>
            </button>
          ) : (
            <div aria-hidden="true" className="min-h-12" />
          )}

          {sessionLive ? (
            <button
              type="button"
              onClick={handleEnd}
              disabled={ui.phase === 'processing'}
              aria-label={strings.endConversation}
              className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#E5484D]/55 bg-[#1A2748] px-2 text-sm font-semibold text-[#FF9A9E] hover:bg-[#23335C] disabled:opacity-50"
            >
              <EndIcon size={18} />
              <span className="truncate">{strings.endShort}</span>
            </button>
          ) : (
            <div aria-hidden="true" className="min-h-12" />
          )}
        </div>
      </footer>

      <LedgerSheet
        open={sheetOpen}
        onClose={closeSheet}
        returnFocusRef={ledgerButtonRef}
        lists={lists}
        strings={strings}
        language={ui.language}
        onRetry={refreshLedger}
      />
    </main>
  );
}
