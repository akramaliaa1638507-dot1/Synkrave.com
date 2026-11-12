import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, subscriptions, users } from "../../src/db";
import { sweepLapsedSubscriptions } from "../../src/lib/subscription-sweep";

/**
 * The daily subscription safety net (src/lib/subscription-sweep.ts) and the cron route that
 * runs it (src/routes/cron.ts).
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

type Tier = "starter" | "pro" | "elite" | "enterprise";
type Status = "on_trial" | "active" | "paused" | "past_due" | "unpaid" | "cancelled" | "expired";

let counter = 0;

async function seedSubscription(params: {
  userId: string;
  tier?: Tier;
  status: Status;
  endsAt?: Date | null;
  renewsAt?: Date | null;
}) {
  counter += 1;
  const [row] = await db
    .insert(subscriptions)
    .values({
      userId: params.userId,
      providerCustomerId: `cust-${counter}`,
      providerSubscriptionId: `sub-${counter}`,
      providerVariantId: "2001",
      tier: params.tier ?? "pro",
      status: params.status,
      billingInterval: "month",
      cancelled: params.status === "cancelled",
      endsAt: params.endsAt ?? null,
      renewsAt: params.renewsAt ?? null,
      providerUpdatedAt: new Date(),
    })
    .returning();
  if (row === undefined) throw new Error("seedSubscription: insert returned no row");
  return row;
}

async function statusOf(id: string) {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.id, id));
  return row?.status;
}

async function tierOf(userId: string) {
  const [row] = await db.select({ tier: users.tier }).from(users).where(eq(users.id, userId));
  return row?.tier;
}

beforeEach(async () => {
  await resetTables();
});

describe("sweepLapsedSubscriptions", () => {
  it("expires a cancelled subscription that ended more than 2 hours ago and drops the user to free", async () => {
    const user = await seedUser({ tier: "pro" });
    const sub = await seedSubscription({
      userId: user.id,
      status: "cancelled",
      endsAt: new Date(Date.now() - 3 * HOUR_MS),
    });

    const result = await sweepLapsedSubscriptions();

    expect(result).toEqual({ expired: 1, usersChecked: 1, tiersChanged: 1, staleActive: 0 });
    expect(await statusOf(sub.id)).toBe("expired");
    expect(await tierOf(user.id)).toBe("free");
  });

  it("waits out the 2 hour grace period so the real webhook normally wins", async () => {
    const user = await seedUser({ tier: "pro" });
    const sub = await seedSubscription({
      userId: user.id,
      status: "cancelled",
      endsAt: new Date(Date.now() - 1 * HOUR_MS),
    });

    const result = await sweepLapsedSubscriptions();

    expect(result.expired).toBe(0);
    expect(await statusOf(sub.id)).toBe("cancelled");
    expect(await tierOf(user.id)).toBe("pro");
  });

  it("keeps a cancelled subscription that has not reached its end date", async () => {
    const user = await seedUser({ tier: "pro" });
    const sub = await seedSubscription({
      userId: user.id,
      status: "cancelled",
      endsAt: new Date(Date.now() + 10 * DAY_MS),
    });

    const result = await sweepLapsedSubscriptions();

    expect(result.expired).toBe(0);
    expect(await statusOf(sub.id)).toBe("cancelled");
    expect(await tierOf(user.id)).toBe("pro");
  });

  it("never touches active, past_due or already expired subscriptions", async () => {
    const user = await seedUser({ tier: "pro" });
    const active = await seedSubscription({ userId: user.id, status: "active", endsAt: new Date(Date.now() - DAY_MS) });
    const pastDue = await seedSubscription({ userId: user.id, status: "past_due" });
    const expired = await seedSubscription({ userId: user.id, status: "expired" });

    const result = await sweepLapsedSubscriptions();

    expect(result.expired).toBe(0);
    expect(await statusOf(active.id)).toBe("active");
    expect(await statusOf(pastDue.id)).toBe("past_due");
    expect(await statusOf(expired.id)).toBe("expired");
  });

  it("keeps the tier from another live subscription when one lapses", async () => {
    const user = await seedUser({ tier: "pro" });
    const lapsed = await seedSubscription({
      userId: user.id,
      tier: "starter",
      status: "cancelled",
      endsAt: new Date(Date.now() - DAY_MS),
    });
    await seedSubscription({ userId: user.id, tier: "pro", status: "active" });

    const result = await sweepLapsedSubscriptions();

    expect(result).toMatchObject({ expired: 1, usersChecked: 1, tiersChanged: 0 });
    expect(await statusOf(lapsed.id)).toBe("expired");
    expect(await tierOf(user.id)).toBe("pro");
  });

  it("is idempotent: a second run finds nothing to do", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedSubscription({ userId: user.id, status: "cancelled", endsAt: new Date(Date.now() - DAY_MS) });

    await sweepLapsedSubscriptions();
    const second = await sweepLapsedSubscriptions();

    expect(second).toEqual({ expired: 0, usersChecked: 0, tiersChanged: 0, staleActive: 0 });
  });

  it("does not wipe a tier an admin comped after the sweep already ran", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedSubscription({ userId: user.id, status: "cancelled", endsAt: new Date(Date.now() - DAY_MS) });
    await sweepLapsedSubscriptions();

    await db.update(users).set({ tier: "elite" }).where(eq(users.id, user.id));
    await sweepLapsedSubscriptions();

    expect(await tierOf(user.id)).toBe("elite");
  });

  it("counts, but does not change, active subscriptions more than 7 days past renewal", async () => {
    const user = await seedUser({ tier: "pro" });
    const stale = await seedSubscription({
      userId: user.id,
      status: "active",
      renewsAt: new Date(Date.now() - 8 * DAY_MS),
    });
    await seedSubscription({ userId: user.id, status: "active", renewsAt: new Date(Date.now() - 3 * DAY_MS) });

    const result = await sweepLapsedSubscriptions();

    expect(result.staleActive).toBe(1);
    expect(result.expired).toBe(0);
    expect(await statusOf(stale.id)).toBe("active");
    expect(await tierOf(user.id)).toBe("pro");
  });
});

describe("GET /api/cron/subscription-sweep", () => {
  const SECRET = "cron-secret-0123456789-0123456789-abcdef";
  let server: TestServer;

  beforeAll(async () => {
    // The secret is read when the first request arrives, so it must be set before that.
    process.env.CRON_SECRET = SECRET;
    server = await startApp();
  });

  afterAll(async () => {
    await server.close();
    delete process.env.CRON_SECRET;
  });

  it("rejects a request with no Authorization header", async () => {
    const res = await send(server.baseUrl, "/api/cron/subscription-sweep");
    expect(res.status).toBe(401);
    expect(res.json.error.code).toBe("invalid_cron_secret");
  });

  it("rejects a wrong secret and a non-Bearer header", async () => {
    const wrong = await send(server.baseUrl, "/api/cron/subscription-sweep", {
      headers: { authorization: `Bearer ${SECRET}x` },
    });
    expect(wrong.status).toBe(401);

    const basic = await send(server.baseUrl, "/api/cron/subscription-sweep", {
      headers: { authorization: `Basic ${SECRET}` },
    });
    expect(basic.status).toBe(401);
  });

  it("runs the sweep for the right secret and returns the counts, uncached", async () => {
    const user = await seedUser({ tier: "pro" });
    await seedSubscription({ userId: user.id, status: "cancelled", endsAt: new Date(Date.now() - DAY_MS) });

    const res = await send(server.baseUrl, "/api/cron/subscription-sweep", {
      headers: { authorization: `Bearer ${SECRET}` },
    });

    expect(res.status).toBe(200);
    expect(res.json).toEqual({ expired: 1, usersChecked: 1, tiersChanged: 1, staleActive: 0 });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(await tierOf(user.id)).toBe("free");
  });
});

describe("GET /api/cron/subscription-sweep without CRON_SECRET", () => {
  it("answers 503 and runs nothing", async () => {
    // A fresh copy of the app, so the environment is read again without the secret.
    vi.resetModules();
    delete process.env.CRON_SECRET;
    const fresh = await startApp();
    try {
      const res = await send(fresh.baseUrl, "/api/cron/subscription-sweep", {
        headers: { authorization: "Bearer anything" },
      });
      expect(res.status).toBe(503);
      expect(res.json.error.code).toBe("cron_not_configured");
    } finally {
      await fresh.close();
    }
  });
});
