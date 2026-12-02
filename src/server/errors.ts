/** Thrown when a required dependency (database, parser key, secret) is not configured. */
export class NotConfiguredError extends Error {
  readonly code = 'not_configured';
  constructor(readonly dependency: string) {
    super('Service is not configured.');
    this.name = 'NotConfiguredError';
  }
}

/** A request-level failure with a fixed, client-safe message. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}
