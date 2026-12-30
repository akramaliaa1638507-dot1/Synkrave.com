import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { db, webhookEvents } from "../db";
import { getEnv } from "../config/env";
import { handlePaddleEvent } from "../lib/billing-sync";
import { asyncHandler, HttpError } from "../lib/http";

/**
 * Paddle webhook. The header "Paddle-Signature: ts=...;h1=..." is HMAC-SHA256 of "ts:rawBody"
 * with the notification destination's secret. The route needs the raw body (see app.ts).
 * No age limit on ts: a replayed body is skipped by its hash, and old subscription states are
 * ignored by updated_at. Events are stored first; a failed one answers 500 so Paddle retries.
 */

const router = Router();

function verifySignature(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  const parts = (header ?? "").split(";").map((part) => part.trim().split("="));
  const ts = parts.find(([key]) => key === "ts")?.[1];
  if (!ts) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${ts}:`).update(rawBody).digest("hex"), "utf8");
  // Two h1 values arrive while a secret is being rotated.
  return parts.some(([key, value]) => {
    const given = Buffer.from(value ?? "", "utf8");
    return key === "h1" && given.length === expected.length && timingSafeEqual(expected, given);
  });
}

router.post(
  "/webhooks/paddle",
  asyncHandler(async (req, res) => {
    const env = getEnv();
    if (!env.PADDLE_WEBHOOK_SECRET) {
      throw new HttpError(503, "billing_not_configured", "Webhook secret not set.");
    }

    // Requires express.raw() on this exact route — see the file-level note above.
    const rawBody = req.body as Buffer;
    const signature = req.get("paddle-signature");

    if (!Buffer.isBuffer(rawBody) || !verifySignature(rawBody, signature, env.PADDLE_WEBHOOK_SECRET)) {
      throw new HttpError(401, "invalid_signature", "Webhook signature verification failed.");
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new HttpError(400, "invalid_payload", "Webhook body is not valid JSON.");
    }
    const eventName: string | undefined = payload?.event_type;
    // Content-derived id, not the event_id Paddle sends. A byte-identical redelivery
    // hashes the same and lands on webhook_events_provider_event_uidx.
    const eventId = createHash("sha256").update(rawBody).digest("hex");

    const [inserted] = await db
      .insert(webhookEvents)
      .values({
        provider: "paddle",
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
        .where(and(eq(webhookEvents.provider, "paddle"), eq(webhookEvents.providerEventId, eventId)))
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
        await handlePaddleEvent(tx, eventName, payload);
      });
      await db.update(webhookEvents).set({ processedAt: new Date(), processingError: null }).where(eq(webhookEvents.id, rowId));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[webhook] paddle event failed", { eventName, rowId, message });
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
