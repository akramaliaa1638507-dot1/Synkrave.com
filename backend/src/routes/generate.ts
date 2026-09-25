THIS_IS_A_CANARY_TEST
import { eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { checkTemplateAccess, MAX_CUSTOM_PROMPT_CHARS, resolvePrompt } from "../config/templates";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../config/models";
import { db, generationHistory } from "../db";
import { generateBlueprint } from "../lib/anthropic";
import { assertWithinPlanLimit, failStalePendingRuns } from "../lib/generationQuota";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * POST /api/generate — the one route that actually spends a plan run and calls the model.
 *
 * Every input the model or the database might reject is checked before anything is written:
 * template existence and tier access (checkTemplateAccess), the prompt itself (resolvePrompt),
 * and the model id (getRunnableModel). Only then does a `pending` row get inserted, which is
 * also the free tier's real quota gate — see generation_history_one_free_per_user_uidx in
 * src/db/schema/index.ts. Paid tiers are checked in assertWithinPlanLimit before that insert.
 */

// Run-cost weighting per model isn't implemented yet — MODELS in config/models.ts has no cost
// field to weight by. Every generation costs 1 run until that's added.
const RUN_COST = 1;

const generateSchema = z.strictObject({
  templateId: z.string().min(1).max(100),
  prompt: z.string().max(MAX_CUSTOM_PROMPT_CHARS).optional(),
  model: z.string().min(1).max(100).optional(),
});

const router = Router();

router.post(
  "/generate",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(generateSchema, req.body);

    const access = checkTemplateAccess(input.templateId, user.tier);
    if (!access.allowed) {
      if (access.reason === "unknown_template") {
        throw new HttpError(400, "unknown_template", "Selected template does not exist.");
      }
      throw new HttpError(
        403,
        "requires_upgrade",
        `The "${access.template.title}" template needs the ${access.requiredTier} plan or higher.`,
      );
    }
    const { template } = access;

    const promptResolution = resolvePrompt(template, input.prompt);
    if (!promptResolution.ok) {
      throw new HttpError(
        400,
        promptResolution.reason,
        promptResolution.reason === "prompt_too_long"
          ? `Keep your description under ${MAX_CUSTOM_PROMPT_CHARS} characters.`
          : "Describe what you want to build first.",
      );
    }

    const runnableModel = getRunnableModel(input.model ?? DEFAULT_MODEL_ID);
    if (runnableModel === undefined) {
      throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
    }

    // Clears out anything this same user abandoned mid-run before the quota check below, so a
    // crashed previous request can never look like an in-flight or already-used run.
    await failStalePendingRuns(user.id);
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
      // The free tier's real limit: this fires when a non-failed free-tier row already exists.
      if (isUniqueViolation(error)) {
        throw new HttpError(403, "plan_limit_reached", "Your free plan's one-time run has already been used.");
      }
      throw error;
    }

    try {
      const generated = await generateBlueprint(runnableModel.apiModelId, promptResolution.prompt);

      await db
        .update(generationHistory)
        .set({
          status: "completed",
          blueprint: generated.blueprint,
          inputTokens: generated.inputTokens,
          outputTokens: generated.outputTokens,
          // Pricing per model isn't wired in yet — leave costMicroUsd null rather than guess at
          // a $/token rate. Fill this in once real Anthropic pricing for this model is known.
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, generationId));

      res.status(200).json({
        success: true,
        generationId,
        model: runnableModel.id,
        blueprint: generated.blueprint,
      });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : "The AI engine failed to generate a blueprint.";
      await db
        .update(generationHistory)
        .set({ status: "failed", errorMessage: message.slice(0, 500), completedAt: new Date() })
        .where(eq(generationHistory.id, generationId));
      throw error;
    }
  }),
);

export default router;
