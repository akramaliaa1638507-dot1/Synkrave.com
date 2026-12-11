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
 * The Lemon Squeezy payment webhook, end to end through the real Express app: raw-body wiring,
 * signature check, storing and de-duplicating events, subscription and tier changes, and token
 * grants. These are the paths that touch money, so they are the ones a migration must not break.
 */

const SECRET = process.env.LEMONSQUEEZY_WEBHOOK_SECRET as string;
const PRO_MONTHLY = process.env.LEMONSQUEEZY_PRO_MONTHLY_VARIANT_ID as string;
const PRO_YEARLY = process.env.LEMONSQUEEZY_PRO_YEARLY_VARIANT_ID as string;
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
  return createHmac("sha256", SECRET).update(body).digest("hex");
}

function deliver(body: string, signature: string | null = sign(body)) {
  return send(server.baseUrl, "/api/webhooks/lemonsqueezy", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...(signature === null ? {} : { "x-signature": signature }) },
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
  return JSON.stringify({
    meta: { event_name: params.event ?? "subscription_created", custom_data: { user_id: params.userId } },
    data: {
      type: "subscriptions",
      id: params.subscriptionId ?? "9001",
      attributes: {
        variant_id: Number(params.variantId ?? PRO_MONTHLY),
        status: params.status ?? "active",
        customer_id: 555,
        updated_at: params.updatedAt ?? "2026-10-01T00:00:00.000Z",
        cancelled: false,
        trial_ends_at: null,
        renews_at: "2026-11-01T00:00:00.000Z",
        ends_at: null,
      },
    },
  });
}

function paymentEvent(params: { invoiceId?: string; subscriptionId?: string; billingReason?: string }): string {
  return JSON.stringify({
    meta: { event_name: "subscription_payment_success" },
    data: {
      type: "subscription-invoices",
      id: params.invoiceId ?? "inv-1",
      attributes: {
        subscription_id: Number(params.subscriptionId ?? "9001"),
        billing_reason: params.billingReason ?? "renewal",
        currency: "USD",
        total: 2900,
      },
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
      subscriptionEvent({ userId: user.id, event: "subscription_updated", status: "active", updatedAt: "2026-10-01T00:00:00.000Z" }),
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
    expect(event.processingError).toContain("variant");
  });

  it("accepts and ignores event types it does not handle", async () => {
    const body = JSON.stringify({ meta: { event_name: "order_created" }, data: { id: "1", attributes: {} } });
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
    expect(grants[0].sourceRef).toBe("lemonsqueezy:invoice:inv-1");
  });

  it("grants twelve months of tokens for a yearly payment", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id, variantId: PRO_YEARLY }));
    await deliver(paymentEvent({ invoiceId: "inv-year" }));
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS * 12);
  });

  it("grants only once per invoice even if the same payment arrives in different bytes", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    await deliver(paymentEvent({ invoiceId: "inv-1" }));
    // Same invoice, different bytes (extra whitespace), so it is not a byte-identical redelivery.
    const res = await deliver(" " + paymentEvent({ invoiceId: "inv-1" }));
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

  it("grants nothing for a plan-change proration charge", async () => {
    const user = await seedUser();
    await deliver(subscriptionEvent({ userId: user.id }));
    await deliver(paymentEvent({ invoiceId: "inv-proration", billingReason: "updated" }));
    expect(await getTokenBalance(user.id)).toBe(0);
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

    // The subscription is recorded, then Lemon Squeezy retries the same payment.
    await deliver(subscriptionEvent({ userId: user.id }));
    const retry = await deliver(payment);
    expect(retry.status).toBe(200);
    expect(await getTokenBalance(user.id)).toBe(PRO_RUNS);

    const events = await db.select().from(webhookEvents).where(eq(webhookEvents.eventType, "subscription_payment_success"));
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
