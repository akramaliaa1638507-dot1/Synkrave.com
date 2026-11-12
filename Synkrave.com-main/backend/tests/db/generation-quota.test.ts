import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedGrant, seedUser } from "../helpers/testDb";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

vi.mock("../../src/lib/tokenWallet", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/tokenWallet")>();
  // Wrapped so a test can make one refund fail. By default it calls the real function.
  return { ...original, refundGeneration: vi.fn(original.refundGeneration) };
});

import { db, generationHistory } from "../../src/db";
import { assertWithinPlanLimit, failStalePendingRuns } from "../../src/lib/generationQuota";
import { HttpError } from "../../src/lib/http";
import * as wallet from "../../src/lib/tokenWallet";
import { consumeTokens, getTokenBalance } from "../../src/lib/tokenWallet";

/**
 * Plan-limit pre-check and stale pending run cleanup (src/lib/generationQuota.ts).
 * These are the two guards routes/generate.ts runs before it spends credits.
 */

const MINUTE_MS = 60_000;

beforeEach(async () => {
  await resetTables();
});

async function seedRun(params: {
  userId: string;
  tier?: "free" | "starter" | "pro" | "elite" | "enterprise";
  status?: "pending" | "completed" | "failed";
  ageMinutes: number;
}) {
  const status = params.status ?? "pending";
  const [row] = await db
    .insert(generationHistory)
    .values({
      userId: params.userId,
      tierAtGeneration: params.tier ?? "pro",
      prompt: "test prompt",
      status,
      createdAt: new Date(Date.now() - params.ageMinutes * MINUTE_MS),
      ...(status === "failed" ? { errorMessage: "seeded failure" } : {}),
      ...(status === "completed"
        ? { blueprint: { app_name: "Test", schema_version: 2 }, completedAt: new Date() }
        : {}),
    })
    .returning();
  if (row === undefined) throw new Error("seedRun: insert returned no row");
  return row;
}

async function runById(id: string) {
  const [row] = await db.select().from(generationHistory).where(eq(generationHistory.id, id));
  if (row === undefined) throw new Error("run not found");
  return row;
}

describe("failStalePendingRuns", () => {
  it("fails a pending run older than 10 minutes and records why", async () => {
    const user = await seedUser({ tier: "pro" });
    const stale = await seedRun({ userId: user.id, ageMinutes: 11 });

    await failStalePendingRuns(user.id);

    const row = await runById(stale.id);
    expect(row.status).toBe("failed");
    expect(row.errorMessage).toBe("Timed out before the AI engine responded.");
    expect(row.completedAt).not.toBeNull();
  });

  it("leaves a recent pending run alone", async () => {
    const user = await seedUser({ tier: "pro" });
    const recent = await seedRun({ userId: user.id, ageMinutes: 5 });

    await failStalePendingRuns(user.id);

    expect((await runById(recent.id)).status).toBe("pending");
  });

  it("does not touch completed or already failed runs", async () => {
    const user = await seedUser({ tier: "pro" });
    const completed = await seedRun({ userId: user.id, status: "completed", ageMinutes: 60 });
    const failed = await seedRun({ userId: user.id, status: "failed", ageMinutes: 60 });

    await failStalePendingRuns(user.id);

    expect((await runById(completed.id)).status).toBe("completed");
    const failedRow = await runById(failed.id);
    expect(failedRow.status).toBe("failed");
    expect(failedRow.errorMessage).toBe("seeded failure");
  });

  it("only cleans up the given user's runs", async () => {
    const mine = await seedUser({ tier: "pro" });
    const other = await seedUser({ tier: "pro" });
    const otherRun = await seedRun({ userId: other.id, ageMinutes: 30 });

    await failStalePendingRuns(mine.id);

    expect((await runById(otherRun.id)).status).toBe("pending");
  });

  it("refunds the credits a stale run had already drawn", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 10 });
    const stale = await seedRun({ userId: user.id, ageMinutes: 15 });
    await consumeTokens(user.id, stale.id, 3);
    expect(await getTokenBalance(user.id)).toBe(7);

    await failStalePendingRuns(user.id);

    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("does not refund twice when it runs again", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 10 });
    const stale = await seedRun({ userId: user.id, ageMinutes: 15 });
    await consumeTokens(user.id, stale.id, 3);

    await failStalePendingRuns(user.id);
    await failStalePendingRuns(user.id);

    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("changes nothing when the refund fails, so the next call can finish the job", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 10 });
    const stale = await seedRun({ userId: user.id, ageMinutes: 15 });
    await consumeTokens(user.id, stale.id, 3);

    vi.mocked(wallet.refundGeneration).mockRejectedValueOnce(new Error("simulated crash during refund"));
    await expect(failStalePendingRuns(user.id)).rejects.toThrow("simulated crash during refund");

    // Nothing was committed: the row is still pending and the credits are still drawn.
    expect((await runById(stale.id)).status).toBe("pending");
    expect(await getTokenBalance(user.id)).toBe(7);

    // The next request picks it up again and completes both steps.
    await failStalePendingRuns(user.id);
    expect((await runById(stale.id)).status).toBe("failed");
    expect(await getTokenBalance(user.id)).toBe(10);
  });

  it("frees a free account whose only run is stuck pending", async () => {
    const user = await seedUser({ tier: "free" });
    await seedRun({ userId: user.id, tier: "free", ageMinutes: 20 });

    // While the stuck row is pending, the unique index blocks a second free run.
    await expect(seedRun({ userId: user.id, tier: "free", ageMinutes: 0 })).rejects.toThrow();

    await failStalePendingRuns(user.id);

    await expect(seedRun({ userId: user.id, tier: "free", ageMinutes: 0 })).resolves.toBeDefined();
  });

  it("is a no-op when there is nothing stale", async () => {
    const user = await seedUser({ tier: "pro" });
    await expect(failStalePendingRuns(user.id)).resolves.toBeUndefined();
  });
});

describe("assertWithinPlanLimit", () => {
  it("lets a free account through without checking any balance", async () => {
    const user = await seedUser({ tier: "free" });
    await expect(assertWithinPlanLimit(user.id, "free", 1)).resolves.toBeUndefined();
  });

  it("blocks a paid account with no credits (403 plan_limit_reached)", async () => {
    const user = await seedUser({ tier: "starter" });
    const error = await assertWithinPlanLimit(user.id, "starter", 1).catch((e) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(403);
    expect(error.code).toBe("plan_limit_reached");
  });

  it("allows a paid account with enough credits", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 5 });
    await expect(assertWithinPlanLimit(user.id, "pro", 5)).resolves.toBeUndefined();
  });

  it("blocks when the cost is more than the balance", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 5 });
    await expect(assertWithinPlanLimit(user.id, "pro", 6)).rejects.toMatchObject({
      status: 403,
      code: "plan_limit_reached",
    });
  });

  it("ignores expired grants", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 50, grantedDaysAgo: 400, expiresInDays: -35 });
    await expect(assertWithinPlanLimit(user.id, "pro", 1)).rejects.toMatchObject({
      code: "plan_limit_reached",
    });
  });

  it("only checks the balance, it never deducts", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedGrant({ userId: user.id, amount: 5 });
    await assertWithinPlanLimit(user.id, "pro", 1);
    expect(await getTokenBalance(user.id)).toBe(5);
  });
});
