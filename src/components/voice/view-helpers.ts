import type { CustomerRow } from '@/lib/api/ledger-api';
import type { Language } from '@/lib/audio/types';
import { formatRupees } from '@/modules/ledger/money';
import { type VoiceUi, useVoiceSession } from '@/hooks/use-voice-session';
import type { UiStrings } from './strings';

export type DraftTransaction = {
  customerName: string;
  amountPaise: number;
  priorBalancePaise: number | null;
  isNewCustomer: boolean;
};

/** Reads ui.draft defensively while the voice hook contract evolves in parallel. */
export function getValidDraft(ui: VoiceUi): DraftTransaction | null {
  const raw = (ui as { draft?: unknown }).draft;
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.customerName !== 'string' || candidate.customerName.trim().length === 0) return null;
  if (typeof candidate.amountPaise !== 'number' || !Number.isSafeInteger(candidate.amountPaise)) return null;
  if (
    candidate.priorBalancePaise !== null &&
    (typeof candidate.priorBalancePaise !== 'number' || !Number.isSafeInteger(candidate.priorBalancePaise))
  ) {
    return null;
  }
  return {
    customerName: candidate.customerName.trim(),
    amountPaise: candidate.amountPaise,
    priorBalancePaise: candidate.priorBalancePaise,
    isNewCustomer: Boolean(candidate.isNewCustomer),
  };
}

/** Integer paise only: formatting never divides into float rupees. */
export function formatPaise(paise: number): string {
  try {
    return formatRupees(paise);
  } catch {
    return '₹—';
  }
}

export function formatSignedBalance(paise: number, strings: UiStrings): string {
  if (paise < 0) return `${formatPaise(-paise)} ${strings.advance}`;
  return formatPaise(paise);
}

function capitalize(value: string, language: Language): string {
  if (!value) return value;
  const [first, ...rest] = Array.from(value);
  return `${(first ?? '').toLocaleUpperCase(language)}${rest.join('')}`;
}

export function formatTimestamp(iso: string, language: Language, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((dateDay - nowDay) / 86_400_000);

  if (diffDays === 0 || diffDays === -1) {
    const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    const dayLabel = capitalize(rtf.format(diffDays, 'day'), language);
    const timeLabel = new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }).format(date);
    return `${dayLabel}, ${timeLabel}`;
  }

  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** First grapheme cluster per word (safe for Devanagari and Telugu combining marks). */
export function getInitials(name: string, language: Language): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (words.length === 0) return '?';

  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        options?: { granularity: 'grapheme' },
      ) => { segment(input: string): Iterable<{ segment: string }> };
    }
  ).Segmenter;
  const segmenter = SegmenterCtor ? new SegmenterCtor(language, { granularity: 'grapheme' }) : null;

  return words
    .map((word) => {
      const first = segmenter
        ? segmenter.segment(word)[Symbol.iterator]().next().value?.segment ?? ''
        : Array.from(word)[0] ?? '';
      return first.toLocaleUpperCase(language);
    })
    .join('');
}

export function buildCustomerAliasMap(customers: CustomerRow[] | undefined): Map<string, string | null> {
  const map = new Map<string, string | null>();
  if (!customers) return map;
  for (const customer of customers) {
    map.set(customer.id, customer.alias);
  }
  return map;
}

export function isBusy(phase: VoiceUi['phase']): boolean {
  return phase === 'requesting-mic' || phase === 'processing' || phase === 'speaking';
}

export function statusLabel(ui: VoiceUi, strings: UiStrings): string {
  switch (ui.phase) {
    case 'requesting-mic': return strings.statusRequestingMic;
    case 'processing': return strings.statusProcessing;
    case 'speaking': return strings.statusSpeaking;
    case 'saved': return strings.statusSaved;
    case 'error': return strings.statusError;
    case 'listening': return ui.awaitingAnswer ? strings.statusNeedsAnswer : strings.statusListening;
    case 'idle': return ui.awaitingAnswer && ui.hasSession && !ui.closed ? strings.statusNeedsAnswer : strings.statusIdle;
  }
}

export function helperText(ui: VoiceUi, strings: UiStrings): string {
  if (ui.closed) return strings.helperClosed;
  if (!ui.hasSession) return strings.helperStart;
  switch (ui.phase) {
    case 'listening': return strings.helperListening;
    case 'processing': return strings.helperProcessing;
    case 'speaking': return strings.helperSpeaking;
    case 'requesting-mic': return strings.helperRequestingMic;
    default: return ui.micBlocked ? strings.helperMicBlocked : strings.helperIdle;
  }
}

export type PrimaryControl = { label: string; ariaDisabled: boolean; onPress: () => void };

export function primaryControl(voice: ReturnType<typeof useVoiceSession>, ui: VoiceUi, strings: UiStrings): PrimaryControl {
  const ignore = () => undefined;
  if (ui.closed) return { label: strings.primaryStartNew, ariaDisabled: ui.phase === 'processing', onPress: voice.newConversation };
  if (!ui.hasSession) {
    const starting = ui.phase === 'requesting-mic';
    return { label: strings.primaryTapToStart, ariaDisabled: starting, onPress: starting ? ignore : () => voice.start(ui.language) };
  }
  switch (ui.phase) {
    case 'requesting-mic': return { label: strings.primaryRequestingMic, ariaDisabled: true, onPress: ignore };
    case 'listening': return { label: strings.primaryDoneSpeaking, ariaDisabled: false, onPress: voice.finishSpeaking };
    case 'processing': return { label: strings.primaryProcessing, ariaDisabled: true, onPress: ignore };
    case 'speaking': return { label: strings.primarySpeaking, ariaDisabled: true, onPress: ignore };
    default: return { label: ui.micBlocked ? strings.primaryTryMicAgain : strings.primaryTapToSpeak, ariaDisabled: false, onPress: voice.enableMicrophone };
  }
}

/** Formats balance readout using integer paise only. */
export function balanceText(balance: { customerName: string; amountPaise: number }, strings: UiStrings): string {
  const amount = formatPaise(Math.abs(balance.amountPaise));
  if (balance.amountPaise > 0) return strings.balanceOwes(balance.customerName, amount);
  if (balance.amountPaise < 0) return strings.balanceAdvance(balance.customerName, amount);
  return strings.balanceSettled(balance.customerName, amount);
}
