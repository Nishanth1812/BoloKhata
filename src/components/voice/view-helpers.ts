import type { Language } from '@/lib/audio/types';
import { formatRupees } from '@/modules/ledger/money';
import { type VoiceUi, useVoiceSession } from '@/hooks/use-voice-session';
import type { UiStrings } from './strings';

/** Integer paise only: formatting never divides into float rupees. */
export function formatPaise(paise: number): string {
  try {
    return formatRupees(paise);
  } catch {
    return '₹—';
  }
}

export function formatTimestamp(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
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
