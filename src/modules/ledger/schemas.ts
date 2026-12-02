import { z } from 'zod';
import { MAX_AMOUNT_PAISE } from './money';

export const recordTransactionInputSchema = z.object({
  workspaceId: z.string().uuid(),
  customerId: z.string().uuid(),
  type: z.enum(['CREDIT', 'REPAYMENT']),
  amountPaise: z.number().int().positive().max(MAX_AMOUNT_PAISE),
  idempotencyKey: z.string().min(1).max(128),
}).strict();
