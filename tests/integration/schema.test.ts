import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { customers, transactions } from "../../src/db/schema";
import { buildSeedData } from "../../src/db/seed-data";

const db = new PGlite();
const orm = drizzle(db);
const workspace = randomUUID();
const other = randomUUID();
const first = randomUUID();
const second = randomUUID();

beforeAll(async () => {
  for (const file of (await readdir("drizzle")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`drizzle/${file}`, "utf8"));
  }
}, 60000);
afterAll(async () => { await db.close(); });

describe("generated migration", () => {
  it("applies and allows duplicate names and null aliases", async () => {
    await orm.insert(customers).values([{ id: first, workspaceId: workspace, name: "Same" }, { id: second, workspaceId: workspace, name: "Same" }]);
    expect((await db.query("select id from customers where name = 'Same'")).rows).toHaveLength(2);
  });
  it("enforces alias uniqueness per workspace", async () => {
    await orm.insert(customers).values({ workspaceId: workspace, name: "A", alias: "Alias" });
    await expect(orm.insert(customers).values({ workspaceId: workspace, name: "B", alias: "Alias" })).rejects.toThrow();
    await orm.insert(customers).values({ workspaceId: other, name: "C", alias: "Alias" });
  });
  it("rejects nonpositive amounts and invalid types", async () => {
    for (const amount of [0, -1]) await expect(db.query("insert into transactions (customer_id,workspace_id,type,amount_paise,idempotency_key) values ($1,$4,'CREDIT',$2,$3)", [first, amount, randomUUID(), workspace])).rejects.toThrow();
    await expect(db.query("insert into transactions (customer_id,workspace_id,type,amount_paise,idempotency_key) values ($1,$3,'OTHER',1,$2)", [first, randomUUID(), workspace])).rejects.toThrow();
  });
  it("enforces workspace idempotency and composite ownership", async () => {
    const key = randomUUID();
    const otherCustomer = randomUUID();
    await orm.insert(customers).values({ id: otherCustomer, workspaceId: other, name: "Other" });
    await orm.insert(transactions).values({ workspaceId: workspace, customerId: first, type: "CREDIT", amountPaise: BigInt(1), idempotencyKey: key });
    await orm.insert(transactions).values({ workspaceId: other, customerId: otherCustomer, type: "CREDIT", amountPaise: BigInt(1), idempotencyKey: key });
    await expect(orm.insert(transactions).values({ workspaceId: workspace, customerId: second, type: "CREDIT", amountPaise: BigInt(1), idempotencyKey: key })).rejects.toThrow();
    try {
      await orm.insert(transactions).values({ workspaceId: workspace, customerId: otherCustomer, type: "CREDIT", amountPaise: BigInt(1), idempotencyKey: randomUUID() });
      expect.fail("ownership foreign key accepted a mismatched workspace");
    } catch (error) {
      expect((error as { cause?: { code?: string } }).cause?.code).toBe("23503");
    }
  });
  it("inserts synthetic seeds and derives balances", async () => {
    const seedWorkspace = randomUUID();
    const seed = buildSeedData({ workspaceId: seedWorkspace, now: new Date(), newId: randomUUID });
    await orm.insert(customers).values(seed.customers);
    await orm.insert(transactions).values(seed.transactions);
    const result = await db.query<{ name: string; balance: string }>("select c.name, sum(case when t.type = 'CREDIT' then t.amount_paise else -t.amount_paise end)::text as balance from customers c join transactions t on t.customer_id = c.id where c.workspace_id = $1 group by c.id order by c.name", [seedWorkspace]);
    expect(result.rows.find((r) => r.name === "Ramesh")?.balance).toBe("80000");
    expect(result.rows.find((r) => r.name === "Suresh")?.balance).toBe("120000");
    expect(result.rows.filter((r) => r.name === "Anita")).toHaveLength(2);
    const scoped = await db.query<{ workspace_id: string }>("select workspace_id from customers where workspace_id = $1", [seedWorkspace]);
    expect(scoped.rows).toHaveLength(4);
    expect(scoped.rows.every((r) => r.workspace_id === seedWorkspace)).toBe(true);
  });
  it("indexes transaction customer lookups and rejects negative session versions", async () => {
    const indexes = await db.query<{ indexdef: string }>("select indexdef from pg_indexes where tablename = 'transactions'");
    expect(indexes.rows.some((r) => /\(customer_id\)/.test(r.indexdef))).toBe(true);
    await expect(db.query("insert into voice_sessions (workspace_id,state,language,version,expires_at) values ($1,'idle','hi',-1,now())", [workspace])).rejects.toThrow();
  });
});
