import { z } from 'zod';

export const LANGUAGES = ['hi-IN', 'te-IN', 'en-IN'] as const;
export const MAX_TRANSCRIPT_CHARS = 500; // Matches the intent parser's limit.

export const startSessionBody = z.strictObject({ language: z.enum(LANGUAGES) });
export const turnBody = z.strictObject({
  sessionId: z.uuid(),
  version: z.number().int().nonnegative().safe(),
  transcript: z.string().min(1).max(MAX_TRANSCRIPT_CHARS),
});
export const sessionIdParam = z.uuid();
