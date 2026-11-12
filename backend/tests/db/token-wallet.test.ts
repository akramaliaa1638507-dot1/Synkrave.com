import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGeneration, seedGrant, seedUser } from "../helpers/testDb";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, generationTokenDraws, tokenGrants } from "../../src/db";
import {
  InsufficientTokensError,
  consumeTokens,
  getTokenBalance,
  grantTokens,
  refundGeneration,
} from "../../src/lib/tokenWallet";

/**
 * The credit wallet: grants, balance, first-in-first-out spending and refunds.
 * Runs on a real (in-process) PostgreSQL, because the rules live partly in SQL
 * (FOR UPDATE, now(), least/greatest, constraints).
 */

const DAY_MS = 86_400_000;

beforeEach(async () => {
  await resetTables();
});

async function grantsOf(userId: string) {
  return db.select().from(tokenGrants).where(eq(tokenGrants.userId, userId));
}

describe("grantTokens", () => {
  it("creates a grant with the full amount remaining and a 365-day expiry", async () => {
    const user = await seedUser();
    const created = await grantTokens({ userId: user.id, amount: 100, source: "tier_allotment" });
    expect(created).toBe(true);

    const [grant] = await grantsOf(user.id);
    expect(grant.amount).toBe(100);
    expect(grant.remaining).toBe(100);
    const days = (grant.expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(days).toBeGreaterThan(364.9);
    expect(days).toBeLessThan(365.1);
    expect(await getTokenBalance(user.id)).toBe(100);
  });

  it("ignores zero and negative amounts", async () => {
    const user = await seedUser();
    expect(await grantTokens({ userId: user.id, amount: 0, source: "admin_adjustment" })).toBe(false);
    expect(await grantTokens({ userId: user.id, amount: -5, source: "admin_adjustment" })).toBe(false);
    expect(await grantsOf(user.id)).toHaveLength(0);
  });

  it("grants only once per sourceRef, so a retried payment cannot mint tokens twice", async () => {
    const user = await seedUser();
    const params = { userId: user.id, amount: 100, source: "tier_allotment" as const, sourceRef: "lemonsqueezy:invoice:1" };
    expect(await grantTokens(params)).toBe(true);
    expect(await grantTokens(params)).toBe(false);
    expect(await grantsOf(user.id)).toHaveLength(1);
    expect(await getTokenBalance(user.id)).toBe(100);
  });

  it("treats different sourceRefs as different grants", async () => {
    const user = await seedUser();
    await grantTokens({ userId: user.id, amount: 100, source: "tier_allotment", sourceRef: "inv:1" });
    await grantTokens({ userId: user.id, amount: 100, source: "tier_allotment", sourceRef: "inv:2" });
    expect(await getTokenBalance(user.id)).toBe(200);
  });

  it("rolls back together with the surrounding transaction", async () => {
    const user = await seedUser();
    await expect(
      db.transaction(async (tx: any) => {
        await grantTokens({ userId: user.id, amount: 100, source: "admin_adjustment", tx });
        throw new Error("something later in the transaction failed");
      }),
    ).rejects.toThrow("something later");
    expect(await getTokenBalance(user.id)).toBe(0);
  });
});

describe("getTokenBalance", () => {
  it("counts only grants that are not expired and still have tokens", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 50 });
    await seedGrant({ userId: user.id, amount: 30, remaining: 0 });
    await seedGrant({ userId: user.id, amount: 40, grantedDaysAgo: 30, expiresInDays: -1 });
    expect(await getTokenBalance(user.id)).toBe(50);
  });

  it("is zero for a user with no grants and never includes another user's tokens", async () => {
    const alice = await seedUser();
    const bob = await seedUser();
    await seedGrant({ userId: bob.id, amount: 99 });
    expect(await getTokenBalance(alice.id)).toBe(0);
    expect(await getTokenBalance(bob.id)).toBe(99);
  });
});

describe("consumeTokens", () => {
  it("spends the oldest grant first and records exactly what it drew from each", async () => {
    const user = await seedUser();
    const older = await seedGrant({ userId: user.id, amount: 5, grantedDaysAgo: 10 });
    const newer = await seedGrant({ userId: user.id, amount: 10, grantedDaysAgo: 1 });
    const generation = await seedGeneration(user.id);

    await consumeTokens(user.id, generation.id, 7);

    const byId = new Map((await grantsOf(user.id)).map((g) => [g.id, g]));
    expect(byId.get(older.id)?.remaining).toBe(0);
    expect(byId.get(newer.id)?.remaining).toBe(8);

    const draws = await db.select().from(generationTokenDraws).where(eq(generationTokenDraws.generationId, generation.id));
    expect(draws).toHaveLength(2);
    expect(draws.find((d) => d.grantId === older.id)?.amount).toBe(5);
    expect(draws.find((d) => d.grantId === newer.id)?.amount).toBe(2);
    expect(await getTokenBalance(user.id)).toBe(8);
  });

  it("can spend the balance down to exactly zero", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 5 });
    const generation = await seedGeneration(user.id);
    await consumeTokens(user.id, generation.id, 5);
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("throws InsufficientTokensError and deducts nothing when the balance is too low", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 3 });
    const generation = await seedGeneration(user.id);

    await expect(consumeTokens(user.id, generation.id, 5)).rejects.toBeInstanceOf(InsufficientTokensError);
    await expect(consumeTokens(user.id, generation.id, 5)).rejects.toMatchObject({ available: 3, required: 5 });

    expect(await getTokenBalance(user.id)).toBe(3);
    const draws = await db.select().from(generationTokenDraws).where(eq(generationTokenDraws.generationId, generation.id));
    expect(draws).toHaveLength(0);
  });

  it("never spends expired grants", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 100, grantedDaysAgo: 30, expiresInDays: -1 });
    await seedGrant({ userId: user.id, amount: 3 });
    const generation = await seedGeneration(user.id);
    await expect(consumeTokens(user.id, generation.id, 5)).rejects.toMatchObject({ available: 3, required: 5 });
  });

  it("does nothing for a cost of zero or less", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 10 });
    const generation = await seedGeneration(user.id);
    await consumeTokens(user.id, generation.id, 0);
    await consumeTokens(user.id, generation.id, -3);
    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("only touches the given user's grants", async () => {
    const alice = await seedUser();
    const bob = await seedUser();
    await seedGrant({ userId: alice.id, amount: 10 });
    await seedGrant({ userId: bob.id, amount: 10 });
    const generation = await seedGeneration(alice.id);
    await consumeTokens(alice.id, generation.id, 4);
    expect(await getTokenBalance(alice.id)).toBe(6);
    expect(await getTokenBalance(bob.id)).toBe(10);
  });
});

describe("refundGeneration", () => {
  it("returns tokens to the grant they came from and extends its expiry by 7 days", async () => {
    const user = await seedUser();
    const grant = await seedGrant({ userId: user.id, amount: 10 });
    const generation = await seedGeneration(user.id);
    await consumeTokens(user.id, generation.id, 4);
    expect(await getTokenBalance(user.id)).toBe(6);

    const [before] = await db.select().from(tokenGrants).where(eq(tokenGrants.id, grant.id));
    await refundGeneration(generation.id);
    const [after] = await db.select().from(tokenGrants).where(eq(tokenGrants.id, grant.id));

    expect(after.remaining).toBe(10);
    const extensionDays = (after.expiresAt.getTime() - before.expiresAt.getTime()) / DAY_MS;
    expect(extensionDays).toBeGreaterThan(6.99);
    expect(extensionDays).toBeLessThan(7.01);
    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("revives a grant that expired after the tokens were drawn, giving it 7 days from now", async () => {
    const user = await seedUser();
    const grant = await seedGrant({ userId: user.id, amount: 10, grantedDaysAgo: 30 });
    const generation = await seedGeneration(user.id);
    await consumeTokens(user.id, generation.id, 4);
    await db.update(tokenGrants).set({ expiresAt: new Date(Date.now() - DAY_MS) }).where(eq(tokenGrants.id, grant.id));
    expect(await getTokenBalance(user.id)).toBe(0);

    await refundGeneration(generation.id);

    const [after] = await db.select().from(tokenGrants).where(eq(tokenGrants.id, grant.id));
    const daysFromNow = (after.expiresAt.getTime() - Date.now()) / DAY_MS;
    expect(daysFromNow).toBeGreaterThan(6.99);
    expect(daysFromNow).toBeLessThan(7.01);
    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("refunds a draw that was split across several grants, each back to its own grant", async () => {
    const user = await seedUser();
    const first = await seedGrant({ userId: user.id, amount: 5, grantedDaysAgo: 10 });
    const second = await seedGrant({ userId: user.id, amount: 10, grantedDaysAgo: 1 });
    const generation = await seedGeneration(user.id);
    await consumeTokens(user.id, generation.id, 7);

    await refundGeneration(generation.id);

    const byId = new Map((await grantsOf(user.id)).map((g) => [g.id, g]));
    expect(byId.get(first.id)?.remaining).toBe(5);
    expect(byId.get(second.id)?.remaining).toBe(10);
  });

  it("cannot double-credit when run twice", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 10 });
    const first = await seedGeneration(user.id);
    const second = await seedGeneration(user.id);

    await consumeTokens(user.id, first.id, 4);
    await refundGeneration(first.id);
    await consumeTokens(user.id, second.id, 4);
    expect(await getTokenBalance(user.id)).toBe(6);

    // A retried cleanup pass for the first generation must not give those 4 back again.
    await refundGeneration(first.id);
    expect(await getTokenBalance(user.id)).toBe(6);

    const draws = await db.select().from(generationTokenDraws).where(eq(generationTokenDraws.generationId, first.id));
    expect(draws.every((d) => d.refundedAmount === d.amount)).toBe(true);
  });

  it("is a harmless no-op for a generation that drew nothing (free tier)", async () => {
    const user = await seedUser();
    await seedGrant({ userId: user.id, amount: 10 });
    const generation = await seedGeneration(user.id);
    await expect(refundGeneration(generation.id)).resolves.toBeUndefined();
    expect(await getTokenBalance(user.id)).toBe(10);
  });
});
