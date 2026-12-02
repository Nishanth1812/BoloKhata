import { z } from 'zod';
import { MAX_AMOUNT_PAISE } from '@/modules/ledger/money';

export const intentSchema = z.object({
  intent: z.enum(['record_credit', 'record_repayment', 'get_balance', 'confirm_transaction', 'correct_transaction', 'cancel_transaction', 'provide_missing_information', 'unknown']),
  customer_name: z.string().trim().min(1).nullable(),
  amount_paise: z.number().int().positive().max(MAX_AMOUNT_PAISE).nullable(),
  language: z.enum(['hi-IN', 'te-IN', 'en-IN', 'other']),
  missing_fields: z.array(z.enum(['customer_name', 'amount_paise'])),
}).strict();
export type Intent = z.infer<typeof intentSchema>;
export function parseIntent(value: unknown): { ok: true; intent: Intent } | { ok: false } {
  try {
    const result = intentSchema.safeParse(value);
    return result.success ? { ok: true, intent: result.data } : { ok: false };
  } catch { return { ok: false }; }
}
