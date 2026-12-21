# Voice API

Routes are thin handlers in `src/app/api`. Orchestration lives in `service.ts`; it drives the pure conversation engine and only the confirmation path can write a transaction.

## Endpoints

| Method | Path | Body / query | Notes |
|---|---|---|---|
| POST | `/api/voice/session` | `{language: 'hi-IN' \| 'te-IN' \| 'en-IN'}` | 201. Issues the workspace cookie on first use and seeds the demo ledger for that workspace. |
| POST | `/api/voice/turn` | `{sessionId, version, transcript}` | 200. One spoken turn. `version` must equal the session's current version. |
| POST | `/api/voice/transcribe` | `{audio: {mimeType, base64}, language}` | 200 `{transcript}`. Sarvam `saaras:v4` (codemix) with Groq Whisper fallback. Empty transcript means unintelligible; the client asks for a repeat. |
| GET | `/api/voice/session/:id` | none | Recovers state after an interruption. |
| GET | `/api/customers` | none | Customers in the caller's workspace with derived `balancePaise`. |
| GET | `/api/transactions` | `?limit=1..100` (default 50) | Newest first. |

Unknown body keys, wrong types, bodies over 8 KB (413), and non-JSON content types (415) are rejected before any state changes. `/api/voice/transcribe` is the exception: its body limit is sized for ~1 MiB of base64 audio, and decoded audio over 1 MiB, non-canonical base64, and unsupported audio MIME types are rejected. It requires a valid workspace cookie, like the turn route.

Speech providers live in `src/modules/speech`. Sarvam STT is primary; Groq `whisper-large-v3-turbo` is used when Sarvam is unconfigured or fails. Sarvam TTS (`bulbul:v4-flash`) is wired into the voice service when `SARVAM_API_KEY` is set, otherwise reply `audio` stays null and the browser falls back to `speechSynthesis`. Keys come only from server env.

## Session and turn response

```
{ sessionId, state, version, language, transcript, reply: {text, key} | null,
  audio: null, committedTransactionId: string | null,
  draft: {customerName, amountPaise, priorBalancePaise, isNewCustomer} | null,
  balance?: {customerName, amountPaise}, listenAfterSpeak: boolean }
```

- `version` increases on every applied turn. Clients send the version they last received.
- `reply` is null on session start and on GET. `transcript` is null on GET.
- `committedTransactionId` is set only when the session is `Completed` after a credit; it is looked up by the draft's idempotency key.
- `draft` is non-null only when `state` is `AwaitingConfirmation`; it is derived from the stored pending draft without exposing customer IDs or idempotency keys. For a new customer, `isNewCustomer` is `true` and `priorBalancePaise` is `null`.
- `balance` appears on the turn that produced a balance (balance inquiry or committed credit). `amountPaise` is signed: negative means the customer has an advance.
- `audio` is null unless a `TextToSpeech` port is wired. A synthesis failure yields `audio: null` and never changes the commit result.

## Errors

All errors use `{error: {code, message}}`. A 409 `version_conflict` also carries `session` with the current state.

| Status | Code | Meaning |
|---|---|---|
| 400 | `invalid_request`, `invalid_json` | Validation failed. |
| 401 | `unauthorized` | Missing, tampered or foreign workspace cookie. |
| 404 | `session_not_found` | Unknown session, or one owned by another workspace. |
| 409 | `version_conflict` | Stale version, or a concurrent turn won. Nothing was written. |
| 409 | `session_closed` | Session is `Completed` or `Cancelled`. |
| 410 | `session_expired` | Idle past the TTL (10 minutes). Unresolved commits are never expired. |
| 413 / 415 | `payload_too_large`, `unsupported_media_type` | Body rejected before parsing. |
| 502 | `speech_provider_error` | Transcription providers failed (both, when both are configured). Fixed text only. |
| 429 | `rate_limited` | In-memory limit hit. |
| 503 | `not_configured` | Database, parser key, workspace secret, or both speech keys (`SARVAM_API_KEY`, `GROQ_API_KEY`) missing. |
| 500 | `internal_error` | Fixed text only. No stack, provider or database text. |

Parser failures (rate limit, timeout, network, invalid output, unauthorized, too long, empty) return 200 with a `repeat_request` reply, the session unchanged, and nothing written.

## Commit rules

- Writes happen only through `CommitTransaction`, which runs after the session is persisted in `Saving` and only after explicit spoken approval (`isExplicitApproval`, via the parser's `expectsConfirmation`).
- The commit creates a new customer (if any) and the CREDIT in one database transaction, then re-reads the row before reporting success.
- A definite rejection (`CustomerNotFound`, `BalanceLimitExceeded`, key conflict) yields `commit_failed`. Any other error is an unknown outcome: the service checks the idempotency key, reports the committed row if it exists, and otherwise retries up to twice with the same key.
- If the check itself fails, the reply is `commit_uncertain_retrying` and a later confirmation reconciles before retrying.
- Names that cannot be spoken safely are rejected before the engine sees them and never reach a commit.

## Operational notes

- The rate limiter is per process. On serverless or multi-instance hosting each instance counts separately, so it only blunts bursts. Session starts are keyed by the first `x-forwarded-for` hop, which a client can supply, so it is best effort.
- Customer resolution loads all customers in the workspace on each resolution. This is fine for a single kirana ledger and should be revisited if ledgers grow.
- Workspace cookies are stateless and cannot be revoked server-side; they expire after 30 days.
