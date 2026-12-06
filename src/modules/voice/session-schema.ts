import { z } from 'zod';
import type { Session } from '@/modules/conversation';

const text = z.string().min(1);
const customer = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('existing'), customerId: text, name: text }),
  z.object({ kind: z.literal('new'), name: text }),
]);

/** Validates the full engine Session persisted as JSON. Unknown keys are dropped on load. */
export const sessionSchema = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  state: z.enum(['Idle', 'Listening', 'Processing', 'Clarification', 'AwaitingConfirmation', 'Saving', 'Completed', 'Cancelled', 'Error']),
  language: z.enum(['hi-IN', 'te-IN', 'en-IN']),
  version: z.number().int().nonnegative().safe(),
  pending: z.object({
    customer: customer.nullable(),
    amountPaise: z.number().int().positive().safe().nullable(),
    priorBalancePaise: z.number().int().safe().nullable(),
  }).nullable(),
  commitKey: text.nullable(),
  expiresAt: z.number().int().safe(),
  operation: z.enum(['credit', 'balance']).optional(),
  resolvingName: text.optional(),
  createName: text.optional(),
  correction: z.boolean().optional(),
  ambiguity: z.object({
    name: text,
    candidates: z.array(z.object({ customerId: text, alias: text })).min(1),
  }).optional(),
  balanceCustomerId: text.optional(),
  balanceCustomerName: text.optional(),
  commitStatus: z.enum(['inflight', 'retryable', 'not_found']).optional(),
  commitAttempt: z.number().int().positive().safe().optional(),
}).transform((value): Session => value as Session);

export function parseStoredSession(value: unknown): Session | null {
  const parsed = sessionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
