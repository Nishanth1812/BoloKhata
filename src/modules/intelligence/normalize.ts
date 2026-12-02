import type { Intent } from './intents';
import { MAX_AMOUNT_PAISE } from '@/modules/ledger/money';

export function normalize(intent: Intent, state: string): Intent | null {
  const amount = intent.amount_paise;
  // Fractional rupees are valid: a paise amount need not be divisible by 100.
  if (amount !== null && (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT_PAISE)) return null;
  const name = intent.customer_name?.replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 60) || null;
  const kind = intent.intent === 'confirm_transaction' && state !== 'AwaitingConfirmation' ? 'unknown' : intent.intent;
  const missing: Intent['missing_fields'] = [];
  if ((kind === 'record_credit' || kind === 'get_balance') && name === null) missing.push('customer_name');
  if (kind === 'record_credit' && amount === null) missing.push('amount_paise');
  return { ...intent, intent: kind, customer_name: name, missing_fields: missing };
}
