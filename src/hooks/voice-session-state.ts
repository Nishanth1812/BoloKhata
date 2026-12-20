import type { Language } from '@/lib/audio/types';
import type { VoiceFailure } from '@/lib/api/voice-api';

/** Business and audio phases the screen renders. Status labels are derived from these plus the flags below. */
export type VoicePhase = 'idle' | 'requesting-mic' | 'listening' | 'processing' | 'speaking' | 'saved' | 'error';

export type VoiceFault = { message: string; action: 'retry' | 'new' | null };

export type VoiceUi = {
  phase: VoicePhase;
  language: Language;
  hasSession: boolean;
  /** Completed, cancelled or expired. Further turns are refused. */
  closed: boolean;
  /** The assistant asked a question and is waiting for the answer. */
  awaitingAnswer: boolean;
  micActive: boolean;
  micBlocked: boolean;
  transcript: string | null;
  reply: { text: string; language: Language } | null;
  balance: { customerName: string; amountPaise: number } | null;
  /** Set only when the server reports a committed transaction. */
  committedTransactionId: string | null;
  notice: string | null;
  fault: VoiceFault | null;
};

export const MAX_TRANSCRIPT_CHARS = 500;
export const DEFAULT_LANGUAGE: Language = 'hi-IN';
/** Hands-free listening ends back at idle after this long without speech. A speech start clears it. */
export const SILENCE_TIMEOUT_MS = 15_000;

export const MIC_DENIED_NOTICE = 'Microphone access is blocked. Type your message below, or allow the microphone in browser settings and tap Try microphone again.';
export const MIC_UNAVAILABLE_NOTICE = 'No microphone is available on this device. Type your message below.';
export const STALE_NOTICE = 'Your conversation was out of date, so it has been refreshed. Please say or type that again.';
export const HEARD_NOTHING_NOTICE = 'I did not catch that. Tap the microphone to try again, or type it.';
export const REPEATED_REPLY_NOTICE = 'Tap the microphone to answer.';
export const RECORD_FAILED_NOTICE = 'We could not record that. Tap the microphone to try again.';
export const AUDIO_FAILED_NOTICE = 'Audio could not play. The reply is shown on screen.';

export const FAULT_COPY: Record<VoiceFailure, VoiceFault> = {
  network: { message: 'Network problem. Check your connection, then try again.', action: 'retry' },
  unauthorized: { message: 'Your session is no longer valid. Start again.', action: 'new' },
  session_not_found: { message: 'We could not find this conversation. Start a new one.', action: 'new' },
  session_expired: { message: 'This conversation expired after 10 minutes without activity. Start a new one.', action: 'new' },
  session_closed: { message: 'This conversation is already finished. Start a new one.', action: 'new' },
  version_conflict: { message: 'Your conversation was out of date. Try again.', action: 'retry' },
  not_configured: { message: 'The voice service is not set up yet. Please try again later.', action: null },
  rate_limited: { message: 'Too many requests. Wait a moment, then try again.', action: 'retry' },
  server: { message: 'Something went wrong. Please try again.', action: 'retry' },
};

export function initialUi(language: Language): VoiceUi {
  return {
    phase: 'idle', language, hasSession: false, closed: false, awaitingAnswer: false, micActive: false, micBlocked: false,
    transcript: null, reply: null, balance: null, committedTransactionId: null, notice: null, fault: null,
  };
}

export function micNotice(failure: 'denied' | 'unavailable'): string {
  return failure === 'denied' ? MIC_DENIED_NOTICE : MIC_UNAVAILABLE_NOTICE;
}
