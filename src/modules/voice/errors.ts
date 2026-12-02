import type { SessionView } from './service';

export type VoiceErrorCode = 'session_not_found' | 'session_expired' | 'session_closed' | 'version_conflict';
const messages: Record<VoiceErrorCode, string> = {
  session_not_found: 'Session not found.',
  session_expired: 'The session has expired. Start a new session.',
  session_closed: 'This session has already finished. Start a new session.',
  version_conflict: 'The session changed. Use the current state and try again.',
};

/** Messages are fixed strings so no database or provider text can reach a response. */
export class VoiceError extends Error {
  constructor(readonly code: VoiceErrorCode, readonly current?: SessionView) {
    super(messages[code]);
    this.name = 'VoiceError';
  }
}
