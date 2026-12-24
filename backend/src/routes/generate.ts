import { eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { checkTemplateAccess, MAX_CUSTOM_PROMPT_CHARS, resolvePrompt } from "../config/templates";
import { defaultModelFor, getRunnableModel, modelAllowedFor } from "../config/models";
import { getPlan } from "../config/plans";
import { db, generationHistory, isUsableBlueprint } from "../db";
import { generateBlueprint, generateKindBlueprint } from "../lib/anthropic";
import { failureDetail } from "../lib/failure-detail";
import { assertEmailVerified } from "../lib/emailVerification";
import { assertWithinPlanLimit, failStalePendingRuns } from "../lib/generationQuota";
import { consumeTokens, InsufficientTokensError, refundGeneration } from "../lib/tokenWallet";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateLimiter } from "../middleware/rateLimit";

const RUN_COST = 1;

const generateSchema = z.strictObject({
  templateId: z.string().min(1).max(100),
  prompt: z.string().max(MAX_CUSTOM_PROMPT_CHARS).optional(),
  model: z.string().min(1).max(100).optional(),
  /**
   * Opt-in to category blueprints (website, automation, agent). Omitted means the original
   * website blueprint, which is what every app build released before the category redesign
   * can render. Do not make 2 the default until those builds are gone.
   */
  schemaVersion: z.literal(2).optional(),
});

const router = Router();

router.post(
  "/generate",
  requireAuth,
  generateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(generateSchema, req.body);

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
    // Fast pre-check only — reads balance, deducts nothing. The actual, race-safe
    // deduction happens via consumeTokens() below, after the pending row exists.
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
        throw new HttpError(403, "plan_limit_reached", "Your free plan's one-time run has already been used.");
      }
      throw error;
    }

    // Free tier never draws tokens — it's gated entirely by the DB unique index above.
    // Every paid ("monthly") tier actually spends tokens here, atomically and FIFO
    // (lib/tokenWallet.ts). This must run before the model call: deducting after
    // completion would let a slow or retried request be called against balance that
    // was never actually reserved.
    const plan = getPlan(user.tier);
    if (plan.limit.kind === "monthly") {
      try {
        await consumeTokens(user.id, generationId, RUN_COST);
      } catch (error) {
        if (error instanceof InsufficientTokensError) {
          await db
            .update(generationHistory)
            .set({
              status: "failed",
              errorMessage: "Insufficient tokens for this run.",
              completedAt: new Date(),
            })
            .where(eq(generationHistory.id, generationId));
          throw new HttpError(403, "plan_limit_reached", `You don't have enough tokens for this run. You have ${error.available} left.`);
        }
        throw error;
      }
    }

    try {
      // One result shape for both paths, so the update and the response are written once.
      // The provider API gets runnableModel.apiModelId (the exact API model string), never the
      // public catalog id (runnableModel.id), which is only the app's own name for the model.
      const generated =
        input.schemaVersion === 2
          ? await generateKindBlueprint(runnableModel.apiModelId, promptResolution.prompt, template.category)
          : { ...(await generateBlueprint(runnableModel.apiModelId, promptResolution.prompt)), kind: undefined };

      await db
        .update(generationHistory)
        .set({
          status: "completed",
          blueprint: generated.blueprint,
          inputTokens: generated.inputTokens,
          outputTokens: generated.outputTokens,
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, generationId));

      res.status(200).json({
        success: true,
        generationId,
        model: runnableModel.id,
        // The app reads this to decide between "ready" and "no usable blueprint". Without it
        // every run looks unusable to the client.
        usable: isUsableBlueprint(generated.blueprint),
        ...(input.schemaVersion === 2 ? { schemaVersion: 2, kind: generated.kind } : {}),
        blueprint: generated.blueprint,
      });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : "The AI engine failed to generate a blueprint.";
      await db
        .update(generationHistory)
        .set({
          status: "failed",
          errorMessage: message.slice(0, 500),
          errorDetail: failureDetail(error),
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, generationId));

      // Refund whatever consumeTokens() drew for this run. Safe to call unconditionally —
      // a free-tier generation drew nothing, so this is a harmless no-op for it. This is
      // what makes an immediate model failure behave consistently with a timeout-based
      // failure (failStalePendingRuns also refunds) — previously only timeouts were
      // refunded, and an immediate failure quietly cost the user tokens for nothing.
      await refundGeneration(generationId);

      throw error;
    }
  }),
);

export default router;
