import { pathToFileURL } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { createVoiceStore } from '../src/db/voice-store';

type Db = PgDatabase<any, any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Fixed demo workspace seeded by `npm run db:seed`. App visitors get their own auto-seeded workspace, so this is for local/manual checks. */
export const DEFAULT_SEED_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';

/** Idempotent: the voice store's seedWorkspace is a no-op once the workspace has any customer. */
export async function seedDatabase(db: Db, workspaceId: string = DEFAULT_SEED_WORKSPACE_ID): Promise<void> {
  await createVoiceStore(db).seedWorkspace(workspaceId);
}

export async function main(
  argv: string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Refusing to seed.');
  const workspaceId = argv[0] ?? env.SEED_WORKSPACE_ID ?? DEFAULT_SEED_WORKSPACE_ID;
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await seedDatabase(drizzle(pool), workspaceId);
    console.log(`Seed complete for workspace ${workspaceId}.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Seed failed.');
    process.exit(1);
  });
}
