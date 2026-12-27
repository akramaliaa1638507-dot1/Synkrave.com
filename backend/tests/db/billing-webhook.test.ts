import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { db, subscriptions, tokenGrants, users, webhookEvents } from "../../src/db";
import { getPlan } from "../../src/config/plans";
import { getTokenBalance } from "../../src/lib/tokenWallet";

/**
 * The Paddle payment webhook, end to end through the real Express app: raw-body wiring,
 * signature check, storing and de-duplicating events, subscription and tier changes, and token
 * grants. These are the paths that touch money, so they are the ones a migration must not break.
 */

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
  const ts = Math.floor(Date.now() / 1000);
  return `ts=${ts};h1=${createHmac("sha256", SECRET).update(`${ts}:${body}`).digest("hex")}`;
}

function deliver(body: string, signature: string | null = sign(body)) {
  return send(server.baseUrl, "/api/webhooks/paddle", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...(signature === null ? {} : { "paddle-signature": signature }) },
  });
}

function subscriptionEvent(params: {
  userId: string;
  event?: string;
  subscriptionId?: string;
  variantId?: string;
  status?: string;
  updatedAt?: string;
}): string {
  const data = {
    id: params.subscriptionId ?? "sub_1",
    status: params.status ?? "active",
    customer_id: "ctm_1",
    custom_data: { user_id: params.userId },
    items: [{ price: { id: params.variantId ?? PRO_MONTHLY } }],
    updated_at: params.updatedAt ?? "2026-10-01T00:00:00.000Z",
    next_billed_at: "2026-11-01T00:00:00.000Z",
    scheduled_change: null,
  };
  const event_type = params.event ?? "subscription.created";
  return JSON.stringify({ event_id: `evt_${event_type}_${data.id}_${data.status}_${data.updated_at}`, event_type, data });
}

function paymentEvent(params: { invoiceId?: string; subscriptionId?: string; origin?: string; priceId?: string }): string {
  const id = params.invoiceId ?? "txn_1";
  return JSON.stringify({
    event_id: `evt_${id}`,
    event_type: "transaction.completed",
    data: {
      id,
      subscription_id: params.subscriptionId ?? "sub_1",
      origin: params.origin ?? "subscription_recurring",
      items: [{ price: { id: params.priceId ?? PRO_MONTHLY } }],
      currency_code: "USD",
      details: { totals: { grand_total: "2900" } },
    },
  });
}

async function userTier(userId: string) {
  const [row] = await db.select({ tier: users.tier }).from(users).where(eq(users.id, userId));
  return row?.tier;
}

describe("signature check", () => {
  it("rejects a delivery with no signature, and stores nothing", async () => {
    const user = await seedUser();
    const res = await deliver(subscriptionEvent({ userId: user.id }), null);
    expect(res.status).toBe(401);
    expect(res.json.error.code).toBe("invalid_signature");
    expect(await db.select().from(webhookEvents)).toHaveLength(0);
    expect(await userTier(user.id)).toBe("free");
  });

  it("rejects a wrong signature and a signature made for a different body", async () => {
    const user = await seedUser();
    const body = subscriptionEvent({ userId: user.id });
    expect((await deliver(body, "0".repeat(64))).status).toBe(401);
    expect((await deliver(body, sign(body + " "))).status).toBe(401);
    expect(await userTier(user.id)).toBe("free");
    expect(await db.select().from(webhookEvents)).toHaveLength(0);
  });

  it("returns 400 for a correctly signed body that is not JSON", async () => {
    const notJson = "this is not json";
    const res = await deliver(notJson);
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_payload");
  });
});

describe("subscription events", () => {
  it("creates the subscription, moves the user to the paid tier, and marks the event processed", async () => {
    const user = await seedUser();
    const res = await deliver(subscriptionEvent({ userId: user.id }));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ received: true });

    expect(await userTier(user.id)).toBe("pro");
    const subs = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id));
    expect(subs).toHaveLength(1);
    expect(subs[0].tier).toBe("pro");
    expect(subs[0].billingInterval).toBe("month");

    const [event] = await db.select().from(webhookEvents);
    expect(event.processedAt).not.toBeNull();
    expect(event.processingError).toBeNull();
    expect(event.attempts).toBe(1);
  });

  it("does not grant any tokens just for creating a subscription", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    expect(await getTokenBalance(user.id)).toBe(0);
  });

  it("acknowledges a byte-identical redelivery without processing it again", async () => {
    const user = await seedUser();
    const body = subscriptionEvent({ userId: user.id });
    expect((await deliver(body)).status).toBe(200);
    const second = await deliver(body);
    expect(second.status).toBe(200);
    expect(second.json).toEqual({ received: true, duplicate: true });
    const events = await db.select().from(webhookEvents);
    expect(events).toHaveLength(1);
    expect(events[0].attempts).toBe(1);
  });

  it("ignores an older event that arrives after a newer one", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id, status: "expired", updatedAt: "2026-10-02T00:00:00.000Z" }));
    expect(await userTier(user.id)).toBe("free");

    // Delivered later, but describes an earlier moment: must not bring the subscription back.
    await deliver(
      subscriptionEvent({ userId: user.id, event: "subscription.updated", status: "active", updatedAt: "2026-10-01T00:00:00.000Z" }),
    );
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id));
    expect(sub.status).toBe("expired");
    expect(await userTier(user.id)).toBe("free");
  });

  it("fails with a 500 and changes nothing for a variant id that is not configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await seedUser();
    const res = await deliver(subscriptionEvent({ userId: user.id, variantId: "424242" }));
    expect(res.status).toBe(500);
    expect(await userTier(user.id)).toBe("free");
    expect(await db.select().from(subscriptions)).toHaveLength(0);
    const [event] = await db.select().from(webhookEvents);
    expect(event.processedAt).toBeNull();
    expect(event.processingError).toContain("price id");
  });

  it("accepts and ignores event types it does not handle", async () => {
    const body = JSON.stringify({ event_id: "evt_other", event_type: "customer.created", data: { id: "ctm_1" } });
    const res = await deliver(body);
    expect(res.status).toBe(200);
    const [event] = await db.select().from(webhookEvents);
    expect(event.processedAt).not.toBeNull();
  });
});

describe("payment events and tokens", () => {
  it("grants one month of tokens for a monthly payment, tagged with the invoice", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    const res = await deliver(paymentEvent({ invoiceId: "inv-1" }));
    expect(res.status).toBe(200);

    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);
    const grants = await db.select().from(tokenGrants).where(eq(tokenGrants.userId, user.id));
    expect(grants).toHaveLength(1);
    expect(grants[0].source).toBe("tier_allotment");
    expect(grants[0].sourceRef).toBe("paddle:transaction:inv-1");
  });

  it("grants twelve months of tokens for a yearly payment", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id, variantId: PRO_YEARLY }));
    await deliver(paymentEvent({ invoiceId: "inv-year", priceId: PRO_YEARLY }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS * 12);
  });

  it("grants only once per invoice even if the same payment arrives in different bytes", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    await deliver(paymentEvent({ invoiceId: "inv-1" }));
    // Same transaction under a new event id.
    const res = await deliver(paymentEvent({ invoiceId: "inv-1" }).replace("evt_inv-1", "evt_again"));
    expect(res.status).toBe(200);
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);
    expect(await db.select().from(tokenGrants).where(eq(tokenGrants.userId, user.id))).toHaveLength(1);
  });

  it("grants again for the next invoice", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    await deliver(paymentEvent({ invoiceId: "inv-1" }));
    await deliver(paymentEvent({ invoiceId: "inv-2" }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS * 2);
  });

  it("grants the prorated difference on a plan change, and nothing on a downgrade", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    const starter = process.env.PADDLE_STARTER_MONTHLY_PRICE_ID as string;
    const change = (invoiceId: string, added: string, removed: string) => {
      const raw: any = paymentEvent({ invoiceId, origin: "subscription_update" });
      const event: any = typeof raw === "string" ? JSON.parse(raw) : raw;
      event.data.items = [
        { price: { id: added }, quantity: 1, proration: { rate: "0.99727" } },
        { price: { id: removed }, quantity: -1, proration: { rate: "0.99727" } },
      ];
      return typeof raw === "string" ? JSON.stringify(event) : event;
    };
    const expected = Math.floor((PRO_RUNS - getPlan("starter").limit.runs) * 0.99727);

    expect((await deliver(change("inv-up", PRO_MONTHLY, starter))).status).toBe(200);
    expect(await getTokenBalance(user.id)).toBe(expected);

    expect((await deliver(change("inv-down", starter, PRO_MONTHLY))).status).toBe(200);
    expect(await getTokenBalance(user.id)).toBe(expected);
  });

  it("answers 500 when a payment arrives before its subscription, then succeeds on retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await seedUser();
    const payment = paymentEvent({ invoiceId: "inv-early" });

    const early = await deliver(payment);
    expect(early.status).toBe(500);
    const [stored] = await db.select().from(webhookEvents);
    expect(stored.processedAt).toBeNull();
    expect(stored.processingError).toContain("before subscription");
    expect(await getTokenBalance(user.id)).toBe(0);

    // The subscription is recorded, then Paddle retries the same payment.
    await deliver(subscriptionEvent({ userId: user.id }));
    const retry = await deliver(payment);
    expect(retry.status).toBe(200);
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);

    const events = await db.select().from(webhookEvents).where(eq(webhookEvents.eventType, "transaction.completed"));
    expect(events).toHaveLength(1);
    expect(events[0].attempts).toBe(2);
    expect(events[0].processedAt).not.toBeNull();
    expect(events[0].processingError).toBeNull();
  });

  it("ignores events for an account that no longer exists", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await deliver(subscriptionEvent({ userId: randomUUID() }));
    expect(res.status).toBe(200);
    expect(await db.select().from(subscriptions)).toHaveLength(0);
  });
});

describe("refunds", () => {
  it("removes the credits of a fully refunded payment", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    await deliver(paymentEvent({ invoiceId: "txn_r" }));
    const data = { action: "refund", status: "approved", type: "full", transaction_id: "txn_r" };
    await deliver(JSON.stringify({ event_id: "evt_adj", event_type: "adjustment.updated", data }));
    expect(await getTokenBalance(user.id)).toBe(0);
  });
});
