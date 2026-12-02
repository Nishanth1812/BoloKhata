import type { Session } from '@/modules/conversation';

export type Language = 'hi-IN' | 'te-IN' | 'en-IN';
export type CustomerRecord = { id: string; name: string; alias: string | null };
export type CommitCustomer = { kind: 'existing'; customerId: string } | { kind: 'new'; name: string };
export type CommitCreditInput = { workspaceId: string; customer: CommitCustomer; amountPaise: number; idempotencyKey: string };
export type CommitCreditResult = { transactionId: string; customerId: string; balancePaise: number; replayed: boolean };
export type TransactionRef = { id: string; customerId: string };

/** Every method is scoped by workspaceId. Implementations own the database transaction boundaries. */
export interface VoiceStore {
  transaction<T>(work: (store: VoiceStore) => Promise<T>): Promise<T>;
  seedWorkspace(workspaceId: string): Promise<void>;
  insertSession(session: Session): Promise<void>;
  loadSession(workspaceId: string, sessionId: string): Promise<Session | null>;
  /** Compare-and-set on the stored version. Returns false when the stored version is not expectedVersion. */
  compareAndSetSession(workspaceId: string, sessionId: string, expectedVersion: number, next: Session): Promise<boolean>;
  listCustomers(workspaceId: string): Promise<CustomerRecord[]>;
  customerBalance(workspaceId: string, customerId: string): Promise<number>;
  findTransactionByKey(workspaceId: string, idempotencyKey: string): Promise<TransactionRef | null>;
  /**
   * Creates the customer (when new) and records the CREDIT in one database transaction, then
   * re-reads the committed row. Throws a ledger rejection error for definite failures; any other
   * error means the outcome is unknown.
   */
  commitCredit(input: CommitCreditInput): Promise<CommitCreditResult>;
}

export type AudioPayload = { mimeType: string; base64: string };
/** Phase 2: speech recognition. Not wired in the API layer yet. */
export interface SpeechToText { transcribe(audio: AudioPayload, language: Language): Promise<string> }
/** Synthesis is best effort: a failure must never hide a committed transaction. */
export interface TextToSpeech { synthesize(text: string, language: Language): Promise<AudioPayload> }
