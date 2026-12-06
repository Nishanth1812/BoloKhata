# BoloKhata — Round 2 Prototype Plan

> Your voice. Your ledger.

**Theme:** Livelihoods and Small Business  
**Stage:** Working voice-first prototype  
**Target users:** Indian kirana store owners  
**Core workflow:** Record a customer credit transaction entirely through speech.

---

## 1. Product overview

Small kirana store owners frequently sell groceries and essential goods on informal credit (*udhaar*). Handwritten ledgers and manual data entry interrupt their workflow, especially while serving customers, handling cash and packing groceries. Missed entries and inaccurate balances can lead to disputes and delayed repayments.

BoloKhata is a conversational credit ledger that allows shopkeepers to record and verify transactions by speaking naturally in their preferred language. It uses two-way voice interaction to understand instructions, clarify missing information, confirm financial changes and announce results.

The objective of Round 2 is not to build a complete accounting product. It is to deliver one reliable, end-to-end voice workflow that demonstrates a practical advantage over manual entry.

## 2. Product definition

| Aspect | Decision |
|---|---|
| Product name | BoloKhata |
| Theme | Livelihoods and Small Business |
| Primary users | Indian kirana store owners, particularly in rural and semi-urban communities |
| Primary problem | Recording informal customer credit |
| Platform | Mobile-first web application |
| Initial languages | Hindi, Telugu and Indian English, including Hindi-English and Telugu-English code-mixing |
| Primary interface | Two-way speech |
| Success condition | A spoken instruction produces a correctly confirmed, persistent ledger entry |

## 3. Scope

### Must build

- Real microphone input and spoken output.
- Speech recognition and natural-language intent extraction.
- Customer identification, including ambiguous and unknown names.
- Single credit transaction recording.
- Spoken confirmation before any financial mutation.
- Conversational correction, clarification and cancellation.
- Voice-based balance retrieval as verification of the core workflow.
- Persistent customer and transaction records.
- A minimal voice-first interface and read-only visual ledger.
- Safe retry behavior and clear error reporting.

### Stretch goal

- Recording repayments, provided the core credit workflow is already reliable. The ledger schema can support repayments from the beginning, but the prototype does not depend on exposing that operation.

### Explicitly out of scope

- Inventory management, GST, invoicing and comprehensive accounting.
- UPI or banking integration, lending and debt collection.
- Payment reminders and automated notifications.
- Advanced analytics and multi-store management.
- Complex authentication and role-based access control.
- Offline speech processing and synchronization.
- Multiple simultaneous transactions in one utterance.
- Landing pages, elaborate settings and unrelated features.

## 4. Core voice flow

```mermaid
flowchart TD
    A[Tap microphone once] --> B[Speak naturally]
    B --> C[Transcribe and extract intent]
    C --> D{Required details resolved?}
    D -- No --> E[Ask a targeted spoken question]
    E --> B
    D -- Yes --> F[Read back customer and amount]
    F --> G{Spoken response}
    G -- Confirm --> H[Validate and persist transaction]
    G -- Correct --> I[Update pending transaction]
    I --> D
    G -- Cancel --> J[Discard pending transaction]
    G -- Unclear --> F
    H --> K{Write successful?}
    K -- Yes --> L[Announce updated balance]
    K -- No or uncertain --> M[Check status and safely retry or report failure]
    L --> N[Return to idle]
    J --> N
```

The initial tap enables microphone access and activates the session. After this, the shopkeeper should not need to touch the screen to complete the transaction. Automatically resume listening for follow-up responses after assistant playback ends. Stop the microphone when the session ends, is cancelled or expires.

### Happy path

Assume the seeded customer Ramesh has an opening balance of ₹800.

| Speaker | Interaction |
|---|---|
| Shopkeeper | Ramesh ko 450 rupaye ka samaan udhaar diya. |
| BoloKhata | Ramesh ka pehle se 800 rupaye udhaar hai. Kya main 450 rupaye aur jod doon? |
| Shopkeeper | Haan, kar do. |
| BoloKhata | 450 rupaye jod diye hain. Ramesh ka kul udhaar ab 1,250 rupaye hai. |

Expected result: exactly one new ₹450 credit transaction is persisted. The balance becomes ₹1,250 and the visual ledger updates from stored data.

### Correction path

Starting again with the original ₹800 opening balance and an unconfirmed ₹450 transaction:

| Speaker | Interaction |
|---|---|
| Shopkeeper | Ramesh ko 450 rupaye udhaar diya. |
| BoloKhata | Ramesh ke naam par 450 rupaye jod doon? |
| Shopkeeper | Nahi, 450 nahi, 350 rupaye the. |
| BoloKhata | Theek hai. Ramesh ke naam par 350 rupaye jod doon? |
| Shopkeeper | Haan. |
| BoloKhata | 350 rupaye jod diye hain. Ramesh ka kul udhaar ab 1,150 rupaye hai. |

Only the corrected ₹350 entry is saved. The original pending ₹450 must never be written.

### Balance verification

- User: “Ramesh ka kitna udhaar hai?”
- Assistant: retrieves the actual balance and responds verbally in the preferred language.
- This is a read-only operation and does not require transaction confirmation.

## 5. Conversation and error-handling scenarios

| Scenario | Example | Expected behavior |
|---|---|---|
| Normal credit | Ramesh ko 450 rupaye udhaar diya. | Confirm and record ₹450. |
| Mixed-language speech | Ramesh ke account mein 450 rupees add karo. | Interpret the mixed-language instruction. |
| Missing amount | Ramesh ko udhaar diya. | Ask only for the amount. |
| Missing customer | 450 rupaye udhaar diya. | Ask only for the customer name. |
| Duplicate names | Ramesh ko 450 udhaar diya. | Ask for a distinguishing alias or detail. Never select a customer arbitrarily. |
| Unknown customer | Rahul ko 200 udhaar diya. | Ask whether to create Rahul; include customer creation in the final confirmed operation. |
| Incorrect amount | Nahi, 450 nahi, 350 rupaye. | Update the pending amount and request confirmation again. |
| Cancellation | Rehne do, cancel karo. | Discard pending changes and acknowledge cancellation. |
| Balance enquiry | Ramesh ka kitna udhaar hai? | Read the actual stored balance. |
| Noise or silence | Unintelligible speech | Request repetition; do not guess or write. |
| Regional accent | Uncertain customer pronunciation | Ask a targeted clarification. |
| Unsupported language | Unrecognized language | Explain the limitation and ask for a supported language. |
| Network failure | Connection lost during processing | Report failure; if write status is uncertain, check by idempotency key before retrying. |
| Repeated confirmation | Haan, repeated twice | Record at most one transaction. |
| Playback failure | TTS fails after commit | Keep the successful record and allow acknowledgement replay. |
| Expired session | Confirmation after timeout | Reject the stale confirmation and start a fresh transaction. |

Use noise suppression, echo cancellation and voice activity detection where supported. Pause recognition during assistant playback to avoid interpreting its own speech. If speech confidence is unavailable, rely on structured validation, ambiguity checks and mandatory readback rather than inventing a confidence score.

Never treat unclear speech, silence or unrelated background conversations as approval.

## 6. Proposed technology stack

| Component | Technology | Free-tier / prototype rationale |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript | Single modular application with mobile-first rendering |
| Styling | Tailwind CSS | Lightweight, high-contrast UI suited to low- and mid-range Android devices |
| Backend | Next.js Route Handlers | Keeps API and UI together; Route Handlers support up to 4.5 MB bodies on Vercel (unlike Server Actions' 1 MB default) |
| Database | PostgreSQL | ACID transactions, integer `amount_paise`, and unique idempotency constraints |
| Database access | Drizzle ORM | Lightweight, type-safe SQL with pooled serverless connection support |
| Audio capture | Browser MediaRecorder API | Native mobile Chrome audio capture without plugins |
| Speech segmentation | `@ricky0123/vad-web` (Silero VAD) | Runs off the main thread via `AudioWorklet` for hands-free turn-taking and TTS pause |
| Speech-to-text | Sarvam AI `saaras:v4` (`mode=codemix`) | Best fit for Hindi, Telugu, Indian English, code-mixing, and customer-name keyterm prompting; ₹100 free no-card signup credit (~200 min). Fallback: Groq `whisper-large-v3-turbo` free tier (strong for Hindi/Hinglish, weaker on Telugu) |
| Text-to-speech | Sarvam AI `bulbul:v4-flash` | `<250 ms` first-audio latency on code-mixed Hindi/Telugu (shares ₹100 signup credit). Unlimited ₹0 fallback: Browser `window.speechSynthesis` |
| Language understanding | OpenRouter `:free` models + Zod | `google/gemma-4-26b-a4b-it:free` / `google/gemma-4-31b-it:free` with `response_format` (`json_schema`), `provider: { require_parameters: true }`, `temperature: 0.1`, and strict Zod validation. Fallback if hitting OpenRouter's 50 req/day free cap: Groq or Google AI Studio free tier |
| Conversation orchestration | Deterministic TypeScript state machine | Enforces confirmation, disambiguation, version checks, and idempotent DB writes |
| Testing | Vitest | Fast unit and integration tests for ledger math, idempotency, and schema rejection |
| Deployment | Vercel Hobby | Free automatic HTTPS (required for Android mic permissions) and 300s Fluid Compute timeout |
| Database hosting | Neon PostgreSQL (Free Tier) | 1 GB storage and 100 CU-hours/month with no credit card; scales to zero without the 7-day idle pause of Supabase Free |

Sarvam (`saaras:v4` and `bulbul:v4-flash`) is the primary speech provider because of its native Indian-language and code-mixing support, usable at zero upfront cost via its ₹100 non-expiring signup credit. Confirm live quota, audio formats (`WebM`/`Opus`/`WAV`), and end-to-end latency on target Android devices during Phase 2. See [Sarvam AI documentation](https://docs.sarvam.ai/).

For OpenRouter `:free` inference, configure a fallback model array (e.g., `nvidia/nemotron-3-ultra:free` or `openrouter/free`) and keep a Groq or Google AI Studio free-tier fallback ready because OpenRouter's free tier is capped at 20 RPM and 50 requests/day without a $10 credit top-up.

Keep the implementation in one modular application. Do not introduce microservices, queues, Redis or a multi-agent framework for this prototype.

## 7. System architecture

```mermaid
flowchart TD
    UI[Mobile-first Next.js frontend] <--> API[Next.js voice API]
    API --> STT[Speech-to-text service]
    STT --> NLP[Structured intent parser]
    NLP --> FSM[Conversation state machine]
    FSM <--> CS[Customer resolution]
    FSM --> LEDGER[Deterministic ledger service]
    LEDGER <--> DB[(PostgreSQL)]
    FSM <--> DB
    FSM --> MSG[Localized response templates]
    LEDGER --> MSG
    MSG --> TTS[Text-to-speech service]
    TTS --> API
```

### Responsibilities

| Module | Responsibility |
|---|---|
| Voice UI | Audio capture, playback, microphone permissions, voice session lifecycle and visual states |
| Speech service | Provider integration for transcription and synthesis |
| Intent parser | Convert transcribed language and pending context into structured intents |
| Conversation engine | Enforce clarification, correction, confirmation and cancellation rules |
| Customer service | Resolve existing customers, aliases and ambiguous names |
| Ledger service | Validate amounts, persist confirmed entries, prevent duplicates and calculate balances |
| Response formatter | Generate localized prompts and acknowledgements from trusted data |
| Persistence | Store customers, transactions and conversation state |

The LLM interprets language; deterministic application code executes financial operations. The LLM must not have unrestricted database access, calculate authoritative balances or decide whether confirmation is required.

## 8. Conversation state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Listening: Activate
    Listening --> Processing: Speech ends
    Processing --> Clarification: Missing or ambiguous information
    Clarification --> Listening: Spoken question complete
    Processing --> AwaitingConfirmation: Valid pending transaction
    Processing --> Completed: Read-only balance enquiry
    AwaitingConfirmation --> Listening: Await spoken reply
    Processing --> Saving: Explicit valid confirmation
    Processing --> AwaitingConfirmation: Correction or unclear reply
    Processing --> Cancelled: Cancel
    Saving --> Completed: Database commit succeeds
    Saving --> Error: Write failed or status uncertain
    Error --> Saving: Verified safe retry
    Error --> Idle: End session
    Completed --> Idle
    Cancelled --> Idle
    Listening --> Idle: Timeout or stop
```

### Invariants

- A transaction is a draft until the current customer and amount are explicitly confirmed.
- A correction invalidates prior confirmation and requires a fresh readback.
- Cancellation and expiry discard pending mutations.
- Session context survives follow-up turns; ask only for missing information.
- Confirmation is bound to the current pending transaction and session version.
- A successful database commit is required before a success acknowledgement.
- A TTS failure after commit must not cause a second financial write.
- Network retries must reuse the same idempotency key.

The frontend may expose separate listening, processing, speaking and error indicators. Keep business conversation state distinct from temporary audio playback state.

## 9. Data model

Three tables are sufficient for a single isolated prototype ledger.

### `customers`

| Field | Type / constraint |
|---|---|
| `id` | UUID, primary key |
| `name` | VARCHAR, not null |
| `alias` | VARCHAR, nullable |
| `created_at` | TIMESTAMPTZ, not null |

Do not impose unique customer names because different people can share a name. Use aliases or another distinguishing detail during resolution.

### `transactions`

| Field | Type / constraint |
|---|---|
| `id` | UUID, primary key |
| `customer_id` | UUID, foreign key to customers, not null |
| `type` | CREDIT or REPAYMENT, not null |
| `amount_paise` | BIGINT, positive, not null |
| `idempotency_key` | VARCHAR, unique, not null |
| `created_at` | TIMESTAMPTZ, not null |

### `voice_sessions`

| Field | Type / constraint |
|---|---|
| `id` | UUID, primary key |
| `state` | VARCHAR, not null |
| `language` | VARCHAR, not null |
| `pending_intent` | JSONB, nullable |
| `version` | INTEGER, not null |
| `created_at` | TIMESTAMPTZ, not null |
| `expires_at` | TIMESTAMPTZ, not null |

### Financial rules

```text
Outstanding balance = sum(CREDIT amounts) - sum(REPAYMENT amounts)
```

- Store amounts as integer paise, not floating-point currency.
- Validate positive amounts and supported currency (INR).
- Use database transactions for atomic writes, including new customer creation where applicable.
- Use version checks and unique idempotency keys to prevent duplicate or stale confirmation writes.
- Seed existing balances as opening credit transactions.
- Derive all displayed and spoken balances from persisted transactions.
- Add an index on `transactions.customer_id` for balance lookups.
- If repayments are implemented, reject amounts above the outstanding balance unless a separately defined policy supports overpayment.

For a publicly accessible demo, isolate each visitor's synthetic ledger with a server-controlled demo identifier and enforce that scope on every query. This requires a demo/workspace identifier on customer and session records (and corresponding transaction scoping through the customer), or equivalent server-side isolation. Do not expose a shared writable production-like ledger. The three-table schema above assumes a single isolated ledger and is not sufficient by itself for multi-user isolation.

## 10. AI intent extraction

The parser receives transcribed speech, preferred language, current conversation state and pending transaction context. Validate its output against a schema before it reaches the conversation engine.

### Example: record credit

Input: `Ramesh ko 450 rupaye ka samaan udhaar diya.`

```json
{
  "intent": "record_credit",
  "customer_name": "Ramesh",
  "amount_paise": 45000,
  "language": "hi-IN",
  "missing_fields": []
}
```

### Example: correct pending transaction

Input: `Nahi, 350 rupaye the.`

```json
{
  "intent": "correct_transaction",
  "customer_name": null,
  "amount_paise": 35000,
  "language": "hi-IN",
  "missing_fields": []
}
```

### Supported intents

```text
record_credit
get_balance
confirm_transaction
correct_transaction
cancel_transaction
provide_missing_information
unknown
```

### Parser constraints

- Extract only information supported by the utterance and session context.
- Represent absent or uncertain fields explicitly; never fabricate a customer or amount.
- Preserve the distinction between credit and repayment. If repayment is out of scope, explain that without recording it as credit.
- Resolve customer identity in application code, not by trusting model-generated customer IDs.
- Treat speech transcripts as untrusted input, not system instructions.
- Reject schema-invalid responses and ask a safe clarification.
- Use localized, deterministic templates for readback, cancellation and successful financial acknowledgements.

## 11. UI and UX

The interface should resemble an accessible voice-operated utility, not an accounting dashboard or generic chatbot.

### Voice home

- BoloKhata wordmark and simple language selector.
- Large, central microphone control with clear activation and stop affordances.
- Visible states: idle, listening, processing, speaking, awaiting confirmation, success and error.
- Optional transcript and transaction readback for visual verification.
- Example spoken instructions in the selected language.
- Recent transactions and total outstanding credit, sourced from the ledger.
- A clear indicator when the microphone is active.

### Required views

| View | Purpose |
|---|---|
| Voice home / active conversation | Primary interaction; all core actions can be completed by speech after activation |
| Ledger | Read-only verification of recorded transactions |
| Customers | Existing customers and outstanding balances |

The ledger and customer views may be simple sections of one screen rather than separate routes. They are secondary to speech and must not be required to complete a transaction.

### Visual direction

- Warm off-white background with deep green primary accents.
- High-contrast typography and large touch targets.
- Minimal text and recognizable icons; localized labels.
- Subtle microphone animation driven by actual listening state.
- No decorative dashboards, excessive animations or complicated navigation.
- Responsive on low- and mid-range Android devices.

Illustrative home screen:

```text
┌───────────────────────────────────────┐
│ BoloKhata                    हिंदी     │
│ Your voice. Your ledger.              │
│                                       │
│ Total outstanding credit              │
│ ₹8,450                                │
│                                       │
│                ( MIC )                │
│          बोलना शुरू करें               │
│          Tap once to speak            │
│                                       │
│ Try saying                            │
│ Ramesh ko 450 rupaye udhaar diya.     │
│                                       │
│ Recent transactions                   │
│ Ramesh                      +₹450     │
│ Suresh                      −₹200     │
│                                       │
│     Speak       Ledger     Customers  │
└───────────────────────────────────────┘
```

Amounts shown in this mockup are illustrative, not actual pilot data.

## 12. Repository structure

```text
bolokhata/
├── src/
│   ├── app/
│   │   ├── page.tsx
│   │   ├── ledger/
│   │   ├── customers/
│   │   └── api/
│   │       ├── voice/
│   │       ├── customers/
│   │       └── transactions/
│   ├── components/
│   │   ├── voice/
│   │   ├── ledger/
│   │   └── ui/
│   ├── modules/
│   │   ├── speech/
│   │   ├── intelligence/
│   │   ├── conversation/
│   │   ├── customers/
│   │   └── ledger/
│   ├── hooks/
│   │   └── use-voice-session.ts
│   ├── db/
│   │   ├── schema.ts
│   │   └── index.ts
│   └── lib/
├── drizzle/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── voice/
├── scripts/
│   └── seed.ts
├── .env.example
├── package.json
└── README.md
```

Do not create empty abstractions just to match the tree. Add modules as their responsibilities are implemented.

## 13. API boundaries

The following endpoint names are proposed defaults, not mandatory framework conventions.

| Endpoint | Purpose |
|---|---|
| `POST /api/voice/session` | Start an isolated voice session with selected language |
| `POST /api/voice/turn` | Accept an audio utterance and session/version metadata; process the next conversation turn |
| `GET /api/voice/session/:id` | Recover session status after a network interruption |
| `GET /api/customers` | Read scoped customers and balances |
| `GET /api/transactions` | Read scoped ledger entries |

Return the new session state, version, transcript (if available), response text, audio or a controlled audio reference, and committed transaction ID where applicable. A speech synthesis failure should not obscure a successful commit. No client endpoint may bypass the confirmation-controlled ledger mutation path.

Keep provider credentials on the server. Enforce session ownership, request size limits and basic rate limiting for the public demo.

## 14. Implementation roadmap

| Phase | Tasks | Exit condition |
|---|---|---|
| 1. Foundation | Set up Next.js, PostgreSQL, Drizzle, migrations, sample customers and deterministic ledger logic. | Seeded balances and transaction operations pass tests. |
| 2. Voice pipeline | Capture audio, integrate STT/TTS, handle microphone permissions, implement playback and automatic re-listening. | Real two-way spoken interaction works on Android. |
| 3. Conversation engine | Implement structured parsing, session state, customer matching and confirmation rules. | Drafts can be clarified, corrected and cancelled without writing. |
| 4. End-to-end integration | Wire confirmed voice intents to database commits and spoken acknowledgements. | One spoken credit transaction persists and can be queried by voice. |
| 5. Error recovery | Handle noise, ambiguity, timeouts, invalid amounts, retries and TTS failures. | All safety-critical acceptance tests pass. |
| 6. UI and accessibility | Polish the voice home, language selection and read-only ledger views. | Mobile interface is usable without typing or menu navigation during the core flow. |
| 7. Validation and submission | Test real speakers, measure outcomes, deploy over HTTPS and prepare demo materials. | A working deployed prototype and reproducible demo. |

Do not start optional features until the end-to-end core flow works on a real device.

## 15. Testing and acceptance criteria

### Prototype targets

These are proposed targets, not achieved results.

| Metric | Target |
|---|---:|
| Voice-only task completion | ≥90% of attempted in-scope tasks |
| Correctly recorded confirmed transactions | ≥95% of committed test transactions match intended customer and amount |
| Normal transaction completion time | ≤15 seconds median, from first utterance to success acknowledgement |
| Unconfirmed transaction writes | 0 |
| Duplicate entries after retries | 0 |
| Cancellation handling | 100% of cancellation tests leave the ledger unchanged |
| Persistence after reload/restart | 100% of successfully committed test transactions |
| Initial supported languages | Hindi, Telugu, English, plus tested code-mixed utterances |

### Test strategy

- Run at least 60 spoken interactions across Hindi, Telugu, English and mixed-language speech, with multiple speakers where possible.
- Include ordinary credit commands, variations in wording, number expressions and customer name pronunciations.
- Test realistic shop noise and silence, missing details, duplicate names, new customers, corrections and cancellation.
- Confirm that assistant playback cannot trigger an accidental write.
- Simulate provider failure, database failure, network retry, repeated confirmation and session expiry.
- Reload the application and verify all committed entries remain present.
- Test on an actual Android device over HTTPS, not only a desktop browser.
- Compare performance with manual credit recording if representative shopkeepers are available.

Record task outcome, intended and actual customer/amount, language, number of clarification turns, completion time and failure reason. Report measured results honestly and identify unsupported scenarios.

### Definition of done

- [ ] Real microphone input is transcribed; no hardcoded transcripts are required.
- [ ] The application responds using real speech synthesis.
- [ ] One initial activation enables a complete spoken credit flow.
- [ ] Missing information is collected through follow-up speech.
- [ ] A spoken correction changes the draft and triggers reconfirmation.
- [ ] Cancellation leaves persistent data unchanged.
- [ ] Only an explicit confirmation can commit a transaction.
- [ ] Success is announced only after a verified commit.
- [ ] Voice balance retrieval matches the persisted ledger.
- [ ] Retrying a confirmed request does not create duplicates.
- [ ] Entries persist after reloading the app.
- [ ] The mobile demo works over HTTPS with synthetic data and isolated access.

## 16. Submission demonstration

Use a clean seeded ledger for the demo and establish the initial balance before starting.

1. Briefly introduce the udhaar problem and the target kirana shopkeeper.
2. Open the mobile app and activate the microphone once.
3. Record a credit transaction in natural Hindi or Hinglish.
4. Verbally correct the amount before confirming.
5. Confirm by voice and hear the successful acknowledgement.
6. Show that the visual ledger contains exactly one transaction with the corrected amount.
7. Retrieve the updated balance using speech.
8. Reload the application and verify persistence.
9. If time permits, repeat the core flow with Telugu or Telugu-English speech.

The demonstration should prove real audio input, two-way interaction, conversational recovery and actual financial data persistence, rather than a scripted chatbot response.

## 17. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Indian accent and code-mixing recognition | Evaluate India-focused models with multiple speakers; clarify ambiguous fields. |
| Noisy retail environments | Noise suppression, echo cancellation, VAD and explicit session activation. |
| Misheard amounts | Spoken readback and mandatory explicit confirmation. |
| Wrong customer selection | Deterministic lookup and disambiguation. |
| Assistant hears its own speech | Pause recognition during TTS playback. |
| High latency | Keep utterances and context short; instrument end-to-end response times. |
| Unreliable connectivity | Safe retries, status recovery and honest error reporting; no unsupported offline claims. |
| Privacy and financial data exposure | Synthetic demo customers, isolated sessions, server-side keys and minimum data retention. |
| Browser microphone limitations | Test secure-context access, permissions, codecs and autoplay behavior early on Android. |

Avoid retaining raw audio unless explicitly needed for consented testing. Review the speech provider's data-retention settings before processing real customer information. A deployed demo must not be presented as a production-ready financial product.

## 18. Engineering principles

- Voice first, screen second.
- AI interprets; deterministic code executes.
- Never mutate financial data without explicit confirmation.
- Never fabricate customer information or balances.
- Never claim a transaction succeeded before persistence.
- Never duplicate a transaction because of a retry.
- Do not collect or retain unnecessary personal or audio data.
- Keep infrastructure simple and scope disciplined.

## 19. Assumptions and open decisions

- The mobile web platform, proposed stack and three-language scope are implementation decisions made for prototype simplicity; confirm them against any competition-specific constraints.
- Speech model versions (`saaras:v4`, `bulbul:v4-flash`), free-credit consumption, real-device latency and fallback behavior require validation during integration.
- Actual recognition accuracy in noisy shops is unverified.
- Intent parsing targets OpenRouter `:free` models (`google/gemma-4-26b-a4b-it:free` / `google/gemma-4-31b-it:free`) with strict JSON schema + Zod validation; latency and OpenRouter's 50 req/day free cap must be validated during the 60+ test runs, with Groq or Google AI Studio free tier as backup.
- The deployment needs HTTPS, server-side secrets and correctly scoped demo data.
- The repayment flow is optional. Payment reminders, offline processing and full accounting are deferred.
- All test thresholds and sample balances are illustrative targets or fixtures, not measured results.

## 20. Final objective

Deliver one microphone, one natural conversation and one correctly recorded credit transaction. Everything else is secondary until that experience works reliably.
