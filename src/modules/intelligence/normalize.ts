import type { Intent } from './intents';
import { MAX_AMOUNT_PAISE } from '@/modules/ledger/money';
import { isExplicitApproval } from './approval';
import type { ParserInput } from './prompt';

export function normalize(intent: Intent, input: ParserInput): Intent | null {
  const amount = intent.amount_paise;
  // Fractional rupees are valid: a paise amount need not be divisible by 100.
  if (amount !== null && (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT_PAISE)) return null;
  const name = intent.customer_name?.replace(/[\p{Cc}<>]/gu, '').trim() || null;
  if (name && Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)).length > 60) return null;
  const kind = intent.intent === 'confirm_transaction' && (!input.expectsConfirmation || !isExplicitApproval(input.transcript, input.language)) ? 'unknown' : intent.intent;
  const missing: Intent['missing_fields'] = [];
  if ((kind === 'record_credit' || kind === 'get_balance') && name === null) missing.push('customer_name');
  if (kind === 'record_credit' && amount === null) missing.push('amount_paise');
  return { ...intent, intent: kind, customer_name: name, missing_fields: missing };
}
