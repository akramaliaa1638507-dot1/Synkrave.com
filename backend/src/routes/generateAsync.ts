import { and, desc, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { checkTemplateAccess, MAX_CUSTOM_PROMPT_CHARS, resolvePrompt } from "../config/templates";
import { defaultModelFor, getRunnableModel, modelAllowedFor } from "../config/models";
import { getPlan } from "../config/plans";
import { blueprintKindOf, db, generationHistory, isUsableBlueprint } from "../db";
import { failureDetail } from "../lib/failure-detail";
import { failGeneration } from "../lib/generation-job";
import { assertEmailVerified } from "../lib/emailVerification";
import { assertWithinPlanLimit, failStalePendingRuns } from "../lib/generationQuota";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { GENERATION_REQUESTED, inngest } from "../lib/inngest/client";
import { consumeTokens, InsufficientTokensError } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateLimiter, generateStatusLimiter } from "../middleware/rateLimit";

/**
 * Async generation for the web app.
 *
 *   POST /api/generate/start        checks access and credits, spends the credit, queues the job,
 *                                   answers 202 with the generationId. Returns in well under a second.
 *   GET  /api/generate/:id/status   the client polls this. pending, failed or completed (with the blueprint).
 *
 * POST /api/generate (routes/generate.ts) is unchanged and still runs the model inside the request,
 * for app builds that already ship. Remove it after cutover when no old client calls it.
 *
 * The checks and the credit spend are the same as in routes/generate.ts, in the same order.
 */

const RUN_COST = 1;

const startSchema = z.strictObject({
  templateId: z.string().min(1).max(100),
  prompt: z.string().max(MAX_CUSTOM_PROMPT_CHARS).optional(),
  model: z.string().min(1).max(100).optional(),
  schemaVersion: z.literal(2).optional(),
});

const statusParamsSchema = z.object({ id: z.uuid() });

const router = Router();

router.post(
  "/generate/start",
  requireAuth,
  generateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(startSchema, req.body);

    const access = checkTemplateAccess(input.templateId, user.tier);
    if (!access.allowed) {
      if ("reason" in access && access.reason === "unknown_template") {
        throw new HttpError(400, "unknown_template", "Selected template does not exist.");
      }
      const reqTier = "requiredTier" in access ? access.requiredTier : "premium";
      throw new HttpError(403, "requires_upgrade", `This template needs the ${reqTier} plan or higher.`);
    }

    const { template } = access;
    const promptVariables = input.prompt ? { userPrompt: input.prompt } : {};
    const promptResolution = resolvePrompt(template, promptVariables);
    if (!promptResolution.ok) {
      throw new HttpError(
        400,
        "reason" in promptResolution ? promptResolution.reason : "bad_request",
        "Describe what you want to build first.",
      );
    }

    const runnableModel = getRunnableModel(input.model ?? defaultModelFor(user.tier));
    if (runnableModel === undefined) {
      throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
    }
    if (!modelAllowedFor(runnableModel.id, user.tier)) {
      throw new HttpError(403, "model_not_on_plan", "This AI model isn't included in your plan. Pick a different one.");
    }

    await failStalePendingRuns(user.id);
    await assertEmailVerified(user.id, user.tier);
    await assertWithinPlanLimit(user.id, user.tier, RUN_COST);

    let generationId: string;
    try {
      const [row] = await db
        .insert(generationHistory)
        .values({
          userId: user.id,
          templateId: template.id,
          tierAtGeneration: user.tier,
          prompt: promptResolution.prompt,
          model: runnableModel.id,
          status: "pending",
          runCost: RUN_COST,
        })
        .returning({ id: generationHistory.id });

      if (row === undefined) {
        throw new HttpError(500, "internal_error", "Could not start the generation.");
      }
      generationId = row.id;
    } catch (error) {
      if (isUniqueViolation(error)) {
        // Free tier: one non-failed run for life. If that run is still pending this is almost
        // always a double tap, so point the client at it instead of saying the plan is used up.
        const [pending] = await db
          .select({ id: generationHistory.id })
          .from(generationHistory)
          .where(and(eq(generationHistory.userId, user.id), eq(generationHistory.status, "pending")))
          .orderBy(desc(generationHistory.createdAt))
          .limit(1);
        if (pending !== undefined) {
          res.status(409).json({
            error: { code: "generation_in_progress", message: "A generation is already running." },
            generationId: pending.id,
          });
          return;
        }
        throw new HttpError(403, "plan_limit_reached", "Your free plan's one-time run has already been used.");
      }
      throw error;
    }

    const plan = getPlan(user.tier);
    if (plan.limit.kind === "monthly") {
      try {
        await consumeTokens(user.id, generationId, RUN_COST);
      } catch (error) {
        if (error instanceof InsufficientTokensError) {
          await db
            .update(generationHistory)
            .set({ status: "failed", errorMessage: "Insufficient tokens for this run.", completedAt: new Date() })
            .where(eq(generationHistory.id, generationId));
          throw new HttpError(403, "plan_limit_reached", `You don't have enough tokens for this run. You have ${error.available} left.`);
        }
        throw error;
      }
    }

    try {
      await inngest.send({
        // Same id twice means one run: Inngest drops the duplicate event.
        id: generationId,
        name: GENERATION_REQUESTED,
        data: {
          generationId,
          modelId: runnableModel.id,
          ...(input.schemaVersion === 2 ? { schemaVersion: 2, kind: template.category } : {}),
        },
      });
    } catch (error) {
      console.error("[generate/start] could not queue the job", error);
      // Nothing will ever run this job, so fail it and give the credit back now.
      await failGeneration(generationId, "Could not queue the generation.", failureDetail(error));
      throw new HttpError(503, "generation_queue_unavailable", "Couldn't start the generation. Try again in a moment.");
    }

    res.status(202).json({
      success: true,
      generationId,
      status: "pending",
      model: runnableModel.id,
      pollAfterMs: 2000,
    });
  }),
);

router.get(
  "/generate/:id/status",
  requireAuth,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const params = statusParamsSchema.safeParse(req.params);
    if (!params.success) {
      throw new HttpError(404, "not_found", "Generation not found.");
    }

    // A run stuck as pending (job never finished) is failed and refunded after 10 minutes, so
    // the person polling gets a final answer instead of waiting forever.
    await failStalePendingRuns(user.id);

    const [row] = await db
      .select({
        id: generationHistory.id,
        status: generationHistory.status,
        model: generationHistory.model,
        blueprint: generationHistory.blueprint,
        errorMessage: generationHistory.errorMessage,
        createdAt: generationHistory.createdAt,
      })
      .from(generationHistory)
      .where(and(eq(generationHistory.id, params.data.id), eq(generationHistory.userId, user.id)))
      .limit(1);

    if (row === undefined) {
      throw new HttpError(404, "not_found", "Generation not found.");
    }

    res.setHeader("Cache-Control", "no-store");

    if (row.status === "pending") {
      res.status(200).json({ success: true, status: "pending", generationId: row.id, createdAt: row.createdAt });
      return;
    }

    if (row.status === "failed" || row.blueprint === null) {
      res.status(200).json({
        success: false,
        status: "failed",
        generationId: row.id,
        message: row.errorMessage ?? "The generation failed.",
      });
      return;
    }

    const kind = blueprintKindOf(row.blueprint);
    res.status(200).json({
      success: true,
      status: "completed",
      generationId: row.id,
      model: row.model,
      usable: isUsableBlueprint(row.blueprint),
      ...(kind !== null ? { schemaVersion: 2, kind } : {}),
      blueprint: row.blueprint,
    });
  }),
);

export default router;
