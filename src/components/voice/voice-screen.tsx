'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MAX_TRANSCRIPT_CHARS, type VoiceUi, useVoiceSession } from '@/hooks/use-voice-session';
import { createFakeAdapters } from '@/lib/audio/fakes';
import type { Language, VoiceAdapters } from '@/lib/audio/types';

const LANGUAGES: { code: Language; native: string; english: string }[] = [
  { code: 'hi-IN', native: 'हिन्दी', english: 'Hindi' },
  { code: 'te-IN', native: 'తెలుగు', english: 'Telugu' },
  { code: 'en-IN', native: 'English', english: 'English (India)' },
];

/** Scripted fakes keep the page usable in dev and tests without a microphone or speech provider. */
const defaultAdapters = createFakeAdapters();

export function VoiceScreen({ adapters = defaultAdapters }: { adapters?: VoiceAdapters }) {
  const voice = useVoiceSession(adapters);
  const { ui } = voice;
  const [typed, setTyped] = useState('');
  const primaryRef = useRef<HTMLButtonElement>(null);
  const previousPhase = useRef(ui.phase);

  // Keep focus on the primary control after a turn. Disabled inputs drop focus, so re-focus when the turn settles.
  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = ui.phase;
    if (was === ui.phase) return;
    const returned = was === 'processing' || was === 'speaking' || was === 'requesting-mic';
    const lost = !document.activeElement || document.activeElement === document.body;
    if ((returned && !isBusy(ui.phase)) || lost) primaryRef.current?.focus();
  }, [ui.phase]);

  const sessionLive = ui.hasSession && !ui.closed;
  const busy = isBusy(ui.phase);
  const primary = primaryControl(voice, ui);

  function onSubmitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = typed;
    setTyped('');
    void voice.submitText(text);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 bg-[#FAF6EE] px-4 py-6 text-[#1F5F3F]">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">BoloKhata</h1>
        <p className="mt-1 text-lg">Your voice. Your ledger.</p>
      </header>

      <fieldset className="flex flex-col gap-2" disabled={ui.hasSession}>
        <legend className="mb-1 text-base font-semibold">Language / भाषा / భాష</legend>
        <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
          {LANGUAGES.map((option) => (
            <label
              key={option.code}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border-2 px-2 py-2 text-center text-base ${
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

      <section aria-label="Voice control" className="flex flex-col items-center gap-3">
        <div className="relative flex items-center justify-center">
          {ui.phase === 'listening' && (
            <span aria-hidden="true" className="absolute inline-flex h-40 w-40 rounded-full bg-[#1F5F3F]/20 motion-safe:animate-ping" />
          )}
          <button
            ref={primaryRef}
            type="button"
            aria-disabled={primary.ariaDisabled}
            onClick={primary.ariaDisabled ? undefined : primary.onPress}
            className="relative flex h-36 w-36 min-h-11 flex-col items-center justify-center gap-2 rounded-full bg-[#1F5F3F] px-3 text-center text-base font-semibold text-[#FAF6EE] aria-disabled:opacity-70"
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
            className="min-h-11 rounded-lg border-2 border-[#1F5F3F] px-4 text-base font-semibold disabled:opacity-60"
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
            <button type="button" onClick={voice.retry} className="min-h-11 rounded-lg bg-[#8A2B2B] px-4 text-base font-semibold text-white">
              Try again
            </button>
          )}
          {ui.fault.action === 'new' && (
            <button type="button" onClick={voice.newConversation} className="min-h-11 rounded-lg bg-[#8A2B2B] px-4 text-base font-semibold text-white">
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
        <section aria-label="Assistant reply" className="rounded-lg bg-white px-3 py-3">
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
              className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-[#1F5F3F] bg-white px-3 text-base disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || typed.trim().length === 0}
              className="min-h-11 shrink-0 rounded-lg bg-[#1F5F3F] px-4 text-base font-semibold text-[#FAF6EE] disabled:opacity-60"
            >
              Send
            </button>
          </div>
        </form>
      )}
    </main>
  );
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

function MicIcon() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

