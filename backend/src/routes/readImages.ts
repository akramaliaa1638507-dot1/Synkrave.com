import { eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { DEFAULT_MODEL_ID, getImageReadModel, getRunnableModel } from "../config/models";
import { getPlan } from "../config/plans";
import { MAX_CUSTOM_PROMPT_CHARS } from "../config/template-types";
import { db, generationHistory } from "../db";
import { computeEditCharge, estimateMaxEditCredits } from "../lib/edit-pricing";
import { failureDetail } from "../lib/failure-detail";
import { failStalePendingRuns } from "../lib/generationQuota";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import {
  IMAGE_MEDIA_TYPES,
  READ_FIXED_INPUT_TOKENS,
  READ_MAX_OUTPUT_TOKENS,
  READ_TOKENS_PER_IMAGE_WORST_CASE,
  readImages,
  type ImageMediaType,
} from "../lib/read-images";
import { InsufficientTokensError, consumeTokens, getTokenBalance, refundGeneration } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";
import { readImagesLimiter } from "../middleware/rateLimit";

/**
 *   POST /api/generate/read-images
 *     { images: [{ mediaType, data }] (1 to 3), prompt?, model? }
 *     -> { success: true, text, creditsCharged }
 *
 * The AI reads the pictures and answers with text. The web app puts that text in the prompt box,
 * drops the pictures, and the person checks the text before pressing Generate. Pictures are not
 * stored: they exist only in this request. Only the text the AI wrote is kept (in the audit row's
 * prompt column, which also keeps the cost), and the row never holds a picture.
 *
 * Paid plans only. Free has no wallet to charge, so it gets upgrade_required.
 *
 * Money, in the same order as chat edits (lib/run-paid-edit.ts):
 *   1. balance check against the worst case, nothing deducted
 *   2. audit row (pending)
 *   3. model call. A failure here costs the person nothing
 *   4. charge the real token cost, then close the row. If closing fails, the charge is refunded
 *
 * Size: the web app shrinks each picture before sending. The limits below are what the server
 * accepts, and app.ts raises the body limit for this one path only. Vercel does not accept a
 * request body above 4.5 MB, so the totals are kept well under that.
 */

/** Base64 characters per picture. 960,000 is about 700 KB of picture. */
export const MAX_IMAGE_BASE64_CHARS = 960_000;
export const MAX_IMAGES = 3;
/** The body limit app.ts sets for this path. Three pictures at the maximum plus a note fit in it. */
export const READ_IMAGES_BODY_LIMIT = "3500kb";

/** What the audit row's prompt column says. It is a label, not the pictures. */
const AUDIT_TEMPLATE_ID = "photo-read";

/**
 * Marker saved in generation_history.blueprint so the row can be "completed" (the table requires
 * a blueprint for that). It is not a blueprint and never reaches a project: its templateId is
 * photo-read and its projectId is null.
 */
const AUDIT_MARKER = { app_name: "Photo read", schema_version: 0, photo_read: true } as const;

const MAX_RUN_COST_ROW = 20;
const MICRO = 1_000_000;

const bodySchema = z.strictObject({
  images: z
    .array(
      z.strictObject({
        mediaType: z.enum(IMAGE_MEDIA_TYPES),
        data: z
          .string()
          .min(100)
          .max(MAX_IMAGE_BASE64_CHARS)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/, "Not valid base64."),
      }),
    )
    .min(1)
    .max(MAX_IMAGES),
  prompt: z.string().max(MAX_CUSTOM_PROMPT_CHARS).optional(),
  model: z.string().min(1).max(100).optional(),
});

/**
 * The first bytes of the file must match the type the client declared. The declared type is
 * never trusted on its own: a mismatch means the file is not what it says it is.
 */
function matchesDeclaredType(mediaType: ImageMediaType, base64: string): boolean {
  const head = Buffer.from(base64.slice(0, 32), "base64");
  switch (mediaType) {
    case "image/jpeg":
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case "image/png":
      return (
        head.length >= 8 &&
        head[0] === 0x89 &&
        head.subarray(1, 4).toString("ascii") === "PNG" &&
        head[4] === 0x0d &&
        head[5] === 0x0a &&
        head[6] === 0x1a &&
        head[7] === 0x0a
      );
    case "image/webp":
      return (
        head.length >= 12 && head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "WEBP"
      );
  }
}

async function markFailed(id: string, message: string, detail: string | null): Promise<void> {
  try {
    await db
      .update(generationHistory)
      .set({ status: "failed", errorMessage: message.slice(0, 500), errorDetail: detail, completedAt: new Date() })
      .where(eq(generationHistory.id, id));
  } catch (error) {
    console.error("[read-images] could not mark run failed", { id, error });
  }
}

async function safeRefund(id: string): Promise<void> {
  try {
    await refundGeneration(id);
  } catch (error) {
    // Loud on purpose: someone has to fix this balance by hand.
    console.error("[read-images] REFUND FAILED, fix balance manually", { id, error });
  }
}

const router = Router();

router.post(
  "/generate/read-images",
  requireAuth,
  readImagesLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(bodySchema, req.body);

    if (getPlan(user.tier).limit.kind !== "monthly") {
      throw new HttpError(
        403,
        "upgrade_required",
        "Reading photos is available on paid plans. Upgrade, or describe your idea in words.",
      );
    }

    for (const image of input.images) {
      if (!matchesDeclaredType(image.mediaType, image.data)) {
        throw new HttpError(400, "invalid_image", "One of the files is not a real JPG, PNG or WebP picture.");
      }
    }

    const requested = input.model ?? DEFAULT_MODEL_ID;
    const runnableModel = getImageReadModel(requested);
    if (runnableModel === undefined) {
      if (getRunnableModel(requested) !== undefined) {
        throw new HttpError(400, "model_cannot_read_images", "This AI engine can't read photos. Pick a different one.");
      }
      throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
    }
    const apiModelId = runnableModel.apiModelId;

    // 1. Balance check against the worst case. Reads only.
    await failStalePendingRuns(user.id);
    const maxCredits = estimateMaxEditCredits(
      apiModelId,
      READ_FIXED_INPUT_TOKENS + input.images.length * READ_TOKENS_PER_IMAGE_WORST_CASE,
      READ_MAX_OUTPUT_TOKENS,
      user.tier,
    );
    const balance = await getTokenBalance(user.id);
    if (balance < maxCredits) {
      throw new HttpError(
        403,
        "plan_limit_reached",
        `You don't have enough credits to read these photos. You have ${balance} left and reading can need up to ${maxCredits}.`,
      );
    }

    // 2. Audit row. runCost is a placeholder until the real cost is known.
    const [row] = await db
      .insert(generationHistory)
      .values({
        userId: user.id,
        projectId: null,
        templateId: AUDIT_TEMPLATE_ID,
        tierAtGeneration: user.tier,
        prompt: `Photo read (${input.images.length} ${input.images.length === 1 ? "picture" : "pictures"})`,
        model: runnableModel.id,
        status: "pending",
        runCost: 1,
      })
      .returning({ id: generationHistory.id });
    if (row === undefined) {
      throw new HttpError(500, "internal_error", "Could not start reading the photos.");
    }
    const auditId = row.id;

    // 3. Model call. Nothing is charged yet.
    let outcome: Awaited<ReturnType<typeof readImages>>;
    try {
      outcome = await readImages({ apiModelId, images: input.images, note: input.prompt ?? "" });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : "The AI couldn't read the photos.";
      await markFailed(auditId, message, failureDetail(error));
      throw error;
    }

    // 4. Charge the real cost, then close the row.
    let charged = false;
    try {
      const charge = computeEditCharge(apiModelId, outcome, user.tier);
      await consumeTokens(user.id, auditId, charge.credits);
      charged = true;

      await db
        .update(generationHistory)
        .set({
          status: "completed",
          blueprint: AUDIT_MARKER as never,
          editSummary: outcome.text.slice(0, 1000),
          inputTokens: outcome.inputTokens,
          outputTokens: outcome.outputTokens,
          costMicroUsd: Math.round(charge.providerCostUsd * MICRO),
          runCost: Math.min(MAX_RUN_COST_ROW, Math.max(1, charge.credits)),
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, auditId));

      res.setHeader("Cache-Control", "no-store");
      res.json({ success: true, text: outcome.text, creditsCharged: charge.credits });
    } catch (error) {
      if (charged) {
        await safeRefund(auditId);
      }
      const failure =
        error instanceof InsufficientTokensError
          ? new HttpError(
              403,
              "plan_limit_reached",
              `You don't have enough credits to read these photos. You have ${error.available} left.`,
            )
          : error;
      const message = failure instanceof HttpError ? failure.message : "The photos were read but the charge failed.";
      await markFailed(auditId, message, failureDetail(failure));
      throw failure;
    }
  }),
);

export default router;
