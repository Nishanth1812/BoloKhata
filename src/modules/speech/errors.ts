export type SpeechErrorCode =
  | 'not_configured'
  | 'timeout'
  | 'provider_error'
  | 'invalid_response'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'invalid_audio'
  | 'invalid_request';

const MESSAGES: Record<SpeechErrorCode, string> = {
  not_configured: 'Speech service is not configured.',
  timeout: 'Speech provider timed out.',
  provider_error: 'Speech provider request failed.',
  invalid_response: 'Speech provider returned an invalid response.',
  payload_too_large: 'Audio is too large.',
  unsupported_media_type: 'Audio type is not supported.',
  invalid_audio: 'Audio data is invalid.',
  invalid_request: 'Speech request is invalid.',
};

/**
 * A fixed-message provider failure. Provider response text, keys, and transcripts are never
 * copied into an error, so callers can safely surface or log the code only.
 */
export class SpeechError extends Error {
  constructor(readonly code: SpeechErrorCode) {
    super(MESSAGES[code]);
    this.name = 'SpeechError';
  }
}
