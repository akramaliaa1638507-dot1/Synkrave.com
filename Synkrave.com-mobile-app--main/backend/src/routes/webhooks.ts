import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { db, webhookEvents } from "../db";
import { getEnv } from "../config/env";
import { handleLemonSqueezyEvent } from "../lib/billing-sync";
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
 *
 * What happens to an event (all the database logic is in src/lib/billing-sync.ts):
 *   - Every delivery is stored first, keyed by a hash of its raw body.
 *   - A byte-identical redelivery of an event that was PROCESSED is acknowledged and skipped.
 *   - A redelivery of an event that FAILED is processed again (attempts is incremented). A
 *     failure answers 500 so Lemon Squeezy retries; it is never turned into a silent 200.
 *   - Processing is one transaction: subscription row, tier and token grant commit together.
 *   - Token grants are idempotent per invoice, so reprocessing can never grant twice.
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

    let payload: any;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new HttpError(400, "invalid_payload", "Webhook body is not valid JSON.");
    }
    const eventName: string | undefined = payload?.meta?.event_name;
    // Content-derived id, not something LS sends explicitly. A byte-identical redelivery
    // hashes the same and lands on webhook_events_provider_event_uidx.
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

    let rowId: string;
    if (inserted) {
      rowId = inserted.id;
    } else {
      const [existing] = await db
        .select({ id: webhookEvents.id, processedAt: webhookEvents.processedAt })
        .from(webhookEvents)
        .where(and(eq(webhookEvents.provider, "lemonsqueezy"), eq(webhookEvents.providerEventId, eventId)))
        .limit(1);
      if (!existing) {
        throw new HttpError(500, "webhook_event_missing", "Could not load the stored webhook event.");
      }
      if (existing.processedAt !== null) {
        res.status(200).json({ received: true, duplicate: true });
        return;
      }
      // Stored earlier but never processed (the previous attempt failed). Try again.
      rowId = existing.id;
    }

    await db
      .update(webhookEvents)
      .set({ attempts: sql`${webhookEvents.attempts} + 1` })
      .where(eq(webhookEvents.id, rowId));

    try {
      await db.transaction(async (tx: any) => {
        await handleLemonSqueezyEvent(tx, eventName, payload);
      });
      await db
        .update(webhookEvents)
        .set({ processedAt: new Date(), processingError: null })
        .where(eq(webhookEvents.id, rowId));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[webhook] lemonsqueezy event failed", { eventName, rowId, message });
      await db
        .update(webhookEvents)
        .set({ processingError: message.slice(0, 1000) })
        .where(eq(webhookEvents.id, rowId));
      throw error;
    }

    res.status(200).json({ received: true });
  }),
);

export default router;
