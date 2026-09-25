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
    
    if (access.allowed === false) {
      if (access.reason === "unknown_template") {
        throw new HttpError(400, "unknown_template", "Selected template does not exist.");
      }
      if (access.reason === "insufficient_tier") {
        throw new HttpError(
          403,
          "requires_upgrade",
          `This template needs the ${access.requiredTier} plan or higher.`,
        );
      }
      throw new HttpError(400, "bad_request", "Template access denied.");
    }

    const { template } = access;
    const promptVariables = input.prompt ? { userPrompt: input.prompt } : {};
    const promptResolution = resolvePrompt(template, promptVariables);
    
    if (promptResolution.ok === false) {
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
      if (isUniqueViolation(error)) {
        throw new HttpError(403, "plan_limit_reached", "Your free plan's one-time run has already been used.");
      }
      throw error;
    }

    try {
      const generated = await generateBlueprint(runnableModel.id, promptResolution.prompt);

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
