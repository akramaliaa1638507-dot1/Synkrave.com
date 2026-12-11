import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { normalizeInstruction } from "../lib/blueprint-edit";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertPaidEditTier, runPaidEdit, sendRevisionConflict } from "../lib/run-paid-edit";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * POST /api/projects/:projectId/edit  (Phase 3 Step 1: chat-based blueprint edits)
 *
 * Request:  { instruction: string, baseRevision: number, model?: string }
 * Success:  { success, changed, generationId, projectId, kind, revision, summary, applied,
 *             attempts, creditsCharged, blueprint }
 *
 * This route only gates and parses the request. The whole paid pipeline (balance check, audit
 * row, model call, charge, compare-and-swap save, refund on failure) lives in
 * lib/run-paid-edit.ts, which the Bug Fixer's /fix route shares. Read the header comment there
 * for the order of events and the billing details.
 *
 * Errors: 403 upgrade_required (free plan), 403 plan_limit_reached, 404 project_not_found,
 * 409 project_archived, 409 revision_conflict (with currentRevision), 422 for legacy or
 * invalid blueprints.
 */

const projectIdSchema = z.uuid();

const editSchema = z.strictObject({
  instruction: z.string(),
  baseRevision: z.number().int().positive(),
  model: z.string().min(1).max(100).optional(),
});

const router = Router();

router.post(
  "/projects/:projectId/edit",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    // Paid tiers only.
    assertPaidEditTier(user.tier);

    // Input.
    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;
    const input = parseBody(editSchema, req.body);
    const instruction = normalizeInstruction(input.instruction);

    const result = await runPaidEdit({
      user: { id: user.id, tier: user.tier },
      projectId,
      instruction,
      baseRevision: input.baseRevision,
      model: input.model,
    });

    if (result.conflict) {
      sendRevisionConflict(res, result.currentRevision);
      return;
    }
    res.status(200).json(result.body);
  }),
);

export default router;
