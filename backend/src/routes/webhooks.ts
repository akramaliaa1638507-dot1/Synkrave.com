import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { db, webhookEvents, users, type MembershipTier } from "../db";
import { getEnv } from "../config/env";
import { getPlan } from "../config/plans";
import { grantTokens } from "../lib/tokenWallet";
import { asyncHandler, HttpError } from "../lib/http";

/**
 * Lemon Squeezy webhook handler. Not verified against a live LS sandbox — the store
 * application is still pending approval as of this writing, so there is nothing to test
 * this against yet. The signature scheme (HMAC-SHA256 over the raw body, header
 * "X-Signature") and the event names/payload shape below follow Lemon Squeezy's documented
 * webhook format; confirm both against current LS docs (or a real test delivery, once
 * approved) before relying on this in production.
 *
 * CRITICAL WIRING REQUIREMENT: signature verification needs the raw, unparsed request
 * body, since re-serializing an already-JSON-parsed body is not guaranteed to reproduce
 * the exact bytes LS signed. This route is mounted with express.raw({ type:
 * "application/json" }) BEFORE the global express.json() body parser reaches it — see
 * the path-specific exception in app.ts. If that wiring is ever removed, req.body here
 * will already be a parsed object, not a Buffer, and signature verification will fail
 * on every request.
 */

const router = Router();

function verifySignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string): boolean {
  if (!signatureHeader) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const givenBuf = Buffer.from(signatureHeader, "utf8");
  if (expectedBuf.length !== givenBuf.length) return false;
  return timingSafeEqual(expectedBuf, givenBuf);
}

function isMembershipTier(value: unknown): value is MembershipTier {
  return typeof value === "string" && ["free", "starter", "pro", "elite", "enterprise"].includes(value);
}

router.post(
  "/webhooks/lemonsqueezy",
  asyncHandler(async (req, res) => {
    const env = getEnv();
    if (!env.LEMONSQUEEZY_WEBHOOK_SECRET) {
      throw new HttpError(503, "billing_not_configured", "Webhook secret not set.");
    }

    // Requires express.raw() on this exact route — see the file-level note above.
    const rawBody = req.body as Buffer;
    const signature = req.get("x-signature");

    if (!Buffer.isBuffer(rawBody) || !verifySignature(rawBody, signature, env.LEMONSQUEEZY_WEBHOOK_SECRET)) {
      throw new HttpError(401, "invalid_signature", "Webhook signature verification failed.");
    }

    const payload = JSON.parse(rawBody.toString("utf8"));
    const eventName: string | undefined = payload?.meta?.event_name;
    // Content-derived id, not something LS sends explicitly — a byte-identical replayed
    // delivery hashes the same and is rejected by webhook_events_provider_event_uidx.
    const eventId = createHash("sha256").update(rawBody).digest("hex");

    const [inserted] = await db
      .insert(webhookEvents)
      .values({
        provider: "lemonsqueezy",
        providerEventId: eventId,
        eventType: eventName ?? "unknown",
        payload,
      })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });

    if (!inserted) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    try {
      await handleEvent(eventName, payload);
      await db.update(webhookEvents).set({ processedAt: new Date() }).where(eq(webhookEvents.id, inserted.id));
    } catch (error) {
      await db
        .update(webhookEvents)
        .set({ processingError: error instanceof Error ? error.message : String(error) })
        .where(eq(webhookEvents.id, inserted.id));
      throw error;
    }

    res.status(200).json({ received: true });
  }),
);

/**
 * Field paths (payload.meta.custom_data.user_id / .tier) rely on custom checkout data set
 * in routes/billing.ts's checkout() — confirm LS actually round-trips checkout[custom][...]
 * fields back into meta.custom_data on the webhook payload; this is the standard LS
 * behavior but has not been confirmed against a live delivery.
 */
async function handleEvent(eventName: string | undefined, payload: any): Promise<void> {
  switch (eventName) {
    case "subscription_created":
    case "subscription_updated":
    case "subscription_payment_success": {
      const userId: string | undefined = payload?.meta?.custom_data?.user_id;
      const tier: unknown = payload?.meta?.custom_data?.tier;

      if (!userId || !isMembershipTier(tier)) {
        throw new Error(
          `Missing or unrecognized user_id/tier in webhook custom_data: ${JSON.stringify(payload?.meta?.custom_data)}`,
        );
      }

      const plan = getPlan(tier);

      // Tier change and the immediate token grant happen together, from this verified
      // event only. routes/admin.ts's manual tier edit must never call grantTokens.
      await db.update(users).set({ tier }).where(eq(users.id, userId));
      await grantTokens({
        userId,
        amount: plan.limit.runs,
        source: "tier_allotment",
        note: `${eventName} — ${tier}`,
      });
      break;
    }
    case "subscription_cancelled": {
      // Standard practice: cancellation stops the NEXT renewal, it does not revoke
      // access already paid for. users.tier is intentionally left untouched here —
      // the user keeps their current tier and features until the paid period actually
      // ends (subscription_expired, below). Existing token grants are untouched either
      // way, per policy: each grant's 365-day clock is independent of subscription status.
      break;
    }
    case "subscription_expired": {
      // The paid period has genuinely ended — either the user cancelled and rode it out,
      // or payment failed and LS gave up retrying. This is the actual access cutoff:
      // revert to free. Existing token grants are still left untouched — they keep
      // expiring on their own 365-day schedules regardless of tier.
      const userId: string | undefined = payload?.meta?.custom_data?.user_id;
      if (!userId) {
        throw new Error(`Missing user_id in subscription_expired custom_data: ${JSON.stringify(payload?.meta)}`);
      }
      await db.update(users).set({ tier: "free" }).where(eq(users.id, userId));
      break;
    }
    default:
      break;
  }
}

export default router;
