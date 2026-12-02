import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, integer, jsonb, pgTable, timestamp, unique, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const TransactionType = { CREDIT: "CREDIT", REPAYMENT: "REPAYMENT" } as const;

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull(),
  name: varchar("name").notNull(),
  alias: varchar("alias"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("customers_id_workspace_id_unique").on(t.id, t.workspaceId), index("customers_workspace_id_idx").on(t.workspaceId), uniqueIndex("customers_workspace_alias_idx").on(t.workspaceId, t.alias).where(sql`${t.alias} IS NOT NULL`)]);

export const transactions = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id").notNull(),
  workspaceId: uuid("workspace_id").notNull(),
  type: varchar("type", { enum: ["CREDIT", "REPAYMENT"] }).notNull(),
  amountPaise: bigint("amount_paise", { mode: "bigint" }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("transactions_workspace_idempotency_key_unique").on(t.workspaceId, t.idempotencyKey), foreignKey({ columns: [t.customerId, t.workspaceId], foreignColumns: [customers.id, customers.workspaceId], name: "transactions_customer_workspace_fk" }), index("transactions_workspace_customer_idx").on(t.workspaceId, t.customerId), index("transactions_customer_id_idx").on(t.customerId), check("transactions_amount_positive", sql`${t.amountPaise} > 0`), check("transactions_type_valid", sql`${t.type} IN ('CREDIT', 'REPAYMENT')`)]);

export const voiceSessions = pgTable("voice_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").notNull(),
  state: varchar("state").notNull(),
  language: varchar("language").notNull(),
  pendingIntent: jsonb("pending_intent"),
  session: jsonb("session").notNull().default(sql`'{}'::jsonb`),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("voice_sessions_workspace_id_idx").on(t.workspaceId), check("voice_sessions_version_nonnegative", sql`${t.version} >= 0`)]);

export type Customer = typeof customers.$inferSelect;
export type NewCustomer = typeof customers.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type VoiceSession = typeof voiceSessions.$inferSelect;
export type NewVoiceSession = typeof voiceSessions.$inferInsert;
