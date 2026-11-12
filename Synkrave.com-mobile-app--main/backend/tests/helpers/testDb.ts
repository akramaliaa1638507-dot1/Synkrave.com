import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "../../src/db/schema";

/**
 * A throwaway PostgreSQL for tests.
 *
 * PGlite is a real Postgres engine running inside the test process. The schema is built from
 * manual-sql/baseline.sql, the same file used to rebuild the production database, so these tests
 * also catch the case where that file and the code drift apart. One database is created per test
 * file; tests call resetTables() in beforeEach to start clean.
 *
 * Database test files replace the application's database client with this one:
 *
 *   vi.mock("../../src/db/client", async () => {
 *     const { getTestDb } = await import("../helpers/testDb");
 *     const { db } = await getTestDb();
 *     return { db, getDB: () => db };
 *   });
 */
export interface TestDb {
  client: PGlite;
  db: ReturnType<typeof drizzle<typeof schema>>;
}

let instance: Promise<TestDb> | undefined;

export function getTestDb(): Promise<TestDb> {
  instance ??= (async () => {
    const client = new PGlite();
    // Tests run from the backend folder (npm test), so this path is relative to it.
    const baseline = readFileSync(path.resolve(process.cwd(), "manual-sql/baseline.sql"), "utf8");
    await client.exec(baseline);
    return { client, db: drizzle(client, { schema }) };
  })();
  return instance;
}

/** Empties every table. users cascades to everything that belongs to a user. */
export async function resetTables(): Promise<void> {
  const { client } = await getTestDb();
  await client.exec("TRUNCATE users, webhook_events RESTART IDENTITY CASCADE");
}

type Tier = "free" | "starter" | "pro" | "elite" | "enterprise";

export async function seedUser(overrides: { email?: string; tier?: Tier; passwordHash?: string } = {}) {
  const { db } = await getTestDb();
  const [row] = await db
    .insert(schema.users)
    .values({
      email: overrides.email ?? `user-${randomUUID()}@example.test`,
      passwordHash: overrides.passwordHash ?? "not-a-real-hash",
      tier: overrides.tier ?? "free",
    })
    .returning();
  if (row === undefined) throw new Error("seedUser: insert returned no row");
  return row;
}

/** A generation row a token draw can point at. */
export async function seedGeneration(userId: string) {
  const { db } = await getTestDb();
  const [row] = await db
    .insert(schema.generationHistory)
    .values({ userId, tierAtGeneration: "pro", prompt: "test prompt" })
    .returning();
  if (row === undefined) throw new Error("seedGeneration: insert returned no row");
  return row;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Inserts a grant directly, with full control over its dates (the real grantTokens always uses
 * "now" and 365 days). `grantedDaysAgo` and `expiresInDays` may be negative or fractional.
 */
export async function seedGrant(params: {
  userId: string;
  amount: number;
  remaining?: number;
  grantedDaysAgo?: number;
  expiresInDays?: number;
  sourceRef?: string;
}) {
  const { db } = await getTestDb();
  const now = Date.now();
  const [row] = await db
    .insert(schema.tokenGrants)
    .values({
      userId: params.userId,
      source: "tier_allotment",
      amount: params.amount,
      remaining: params.remaining ?? params.amount,
      grantedAt: new Date(now - (params.grantedDaysAgo ?? 0) * DAY_MS),
      expiresAt: new Date(now + (params.expiresInDays ?? 365) * DAY_MS),
      sourceRef: params.sourceRef ?? null,
    })
    .returning();
  if (row === undefined) throw new Error("seedGrant: insert returned no row");
  return row;
}
