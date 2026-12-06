import type { Language } from '@/lib/audio/types';
import { formatRupees } from '@/modules/ledger/money';
import { type VoiceUi, useVoiceSession } from '@/hooks/use-voice-session';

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

export function statusLabel(ui: VoiceUi): string {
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

export function helperText(ui: VoiceUi): string {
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

export type PrimaryControl = { label: string; ariaDisabled: boolean; onPress: () => void };

export function primaryControl(voice: ReturnType<typeof useVoiceSession>, ui: VoiceUi): PrimaryControl {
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

export function balanceText(balance: { customerName: string; amountPaise: number }): string {
  const amount = balanceFormatter.format(Math.abs(balance.amountPaise) / 100);
  if (balance.amountPaise > 0) return `${balance.customerName} owes ${amount}`;
  if (balance.amountPaise < 0) return `${balance.customerName} has ${amount} advance`;
  return `${balance.customerName} balance is ${amount}`;
}
