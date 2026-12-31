import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, subscriptions, users, webhookEvents } from "../../src/db";
import { getPlan } from "../../src/config/plans";
import { getTokenBalance } from "../../src/lib/tokenWallet";

/** The Paddle webhook end to end: signature, tier changes, credit grants and refunds. */

const SECRET = process.env.PADDLE_WEBHOOK_SECRET as string;
const PRO_MONTHLY = process.env.PADDLE_PRO_MONTHLY_PRICE_ID as string;
const PRO_YEARLY = process.env.PADDLE_PRO_YEARLY_PRICE_ID as string;
const PRO_RUNS = getPlan("pro").limit.runs;

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});
afterAll(async () => {
  await server.close();
});
beforeEach(async () => {
  await resetTables();
});

function sign(body: string): string {
  return `ts=1700000000;h1=${createHmac("sha256", SECRET).update(`1700000000:${body}`).digest("hex")}`;
}

function deliver(event: object, signature?: string) {
  const body = JSON.stringify(event);
  return send(server.baseUrl, "/api/webhooks/paddle", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", "paddle-signature": signature ?? sign(body) },
  });
}

function subscription(userId: string, extra: object = {}) {
  return {
    event_type: "subscription.updated",
    data: {
      id: "sub_1",
      status: "active",
      customer_id: "ctm_1",
      updated_at: "2026-10-01T00:00:00Z",
      next_billed_at: "2026-11-01T00:00:00Z",
      custom_data: { user_id: userId },
      items: [{ price: { id: PRO_MONTHLY } }],
      ...extra,
    },
  };
}

function payment(userId: string, id = "txn_1", extra: object = {}) {
  return {
    event_type: "transaction.completed",
    data: {
      id,
      subscription_id: "sub_1",
      origin: "web",
      currency_code: "USD",
      custom_data: { user_id: userId },
      items: [{ price: { id: PRO_MONTHLY } }],
      details: { totals: { grand_total: "2900" } },
      ...extra,
    },
  };
}

function refund(transactionId = "txn_1", extra: object = {}) {
  return {
    event_type: "adjustment.updated",
    data: { id: "adj_1", action: "refund", status: "approved", type: "full", transaction_id: transactionId, ...extra },
  };
}

async function userTier(userId: string) {
  const [row] = await db.select({ tier: users.tier }).from(users).where(eq(users.id, userId));
  return row?.tier;
}

describe("Paddle webhook", () => {
  it("rejects a wrong signature and stores nothing", async () => {
    const user = await seedUser();
    const res = await deliver(subscription(user.id), `ts=1700000000;h1=${"0".repeat(64)}`);
    expect(res.status).toBe(401);
    expect(await db.select().from(webhookEvents)).toHaveLength(0);
    expect(await userTier(user.id)).toBe("free");
  });

  it("moves the user to the paid tier without granting credits", async () => {
    const user = await seedUser();
    expect((await deliver(subscription(user.id))).status).toBe(200);
    expect(await userTier(user.id)).toBe("pro");
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("ignores an older state that arrives late", async () => {
    const user = await seedUser();
    await deliver(subscription(user.id, { status: "canceled", canceled_at: "2026-10-02T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" }));
    await deliver(subscription(user.id));
    const [row] = await db.select().from(subscriptions);
    expect(row.status).toBe("cancelled");
    expect(await userTier(user.id)).toBe("free");
  });

  it("grants once per transaction, and twelve months for a yearly price", async () => {
    const user = await seedUser();
    await deliver(payment(user.id));
    await deliver(payment(user.id, "txn_1", { note: "different bytes" }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);
    await deliver(payment(user.id, "txn_2", { items: [{ price: { id: PRO_YEARLY } }] }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS * 13);
  });

  it("grants nothing for a plan-change charge", async () => {
    const user = await seedUser();
    await deliver(payment(user.id, "txn_1", { origin: "subscription_update" }));
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("removes unused credits on an approved full refund, not while it is pending", async () => {
    const user = await seedUser();
    await deliver(payment(user.id));
    await deliver(refund("txn_1", { status: "pending_approval" }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);
    await deliver(refund());
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("removes the unused credits on a partial refund too", async () => {
    const user = await seedUser();
    await deliver(payment(user.id));
    await deliver(refund("txn_1", { type: "partial" }));
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("grants nothing when the refund arrived before the payment", async () => {
    const user = await seedUser();
    await deliver(refund());
    await deliver(payment(user.id));
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("grants the difference once for an upgrade started by the user", async () => {
    const user = await seedUser();
    const starter = process.env.PADDLE_STARTER_MONTHLY_PRICE_ID as string;
    await deliver(subscription(user.id, { items: [{ price: { id: starter } }] }));
    await db.update(subscriptions).set({ upgradeFromPriceId: starter, upgradeToPriceId: PRO_MONTHLY, upgradeRequestedAt: new Date() });
    const upgrade = payment(user.id, "txn_up", {
      origin: "subscription_update",
      details: { totals: { grand_total: "1000" }, line_items: [{ price_id: PRO_MONTHLY, proration: { rate: "0.5" } }] },
    });
    await deliver(upgrade);
    await deliver({ ...upgrade, note: "again" });
    expect(await getTokenBalance(user.id)).toBe((PRO_RUNS - getPlan("starter").limit.runs) / 2);
  });
});
