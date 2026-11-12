import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { assertEditableBlueprint, normalizeInstruction } from "../lib/blueprint-edit";
import {
  buildFixInstruction,
  checkBlueprintHealth,
  describeFixForHistory,
  selectFixBatch,
} from "../lib/blueprint-health";
import { createEditPreview } from "../lib/edit-proposals";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertPaidEditTier, sendRevisionConflict } from "../lib/run-paid-edit";
import { getAuth, requireAuth } from "../middleware/auth";
import { editPreviewLimiter } from "../middleware/rateLimit";

/**
 * POST /api/projects/:projectId/fix/preview  (Check & fix, the two-step version)
 *
 * Request:  { baseRevision: number, issueIds?: string[], model?: string }
 * Success:  the same body as POST /edit/preview ({ success, changed, proposalId, projectId, kind,
 *           baseRevision, revision, summary, applied, attempts, credits, expiresAt, blueprint })
 *           plus issueIds: the ids of the problems this run worked on.
 *
 * Same rules as the older POST /fix (routes/projectFix.ts, which still serves the Expo app):
 *   - The problems are found HERE, from the saved blueprint. The client never sends problem text.
 *     `issueIds` is only a filter over what the server just found.
 *   - One run works on at most MAX_FIX_ISSUES problems, errors first.
 *   - Nothing to fix means no model call and no cost (409 nothing_to_fix).
 *
 * What is different: the model runs, but nothing is saved and no credits are taken. The result is
 * stored as an edit proposal. Accept and Reject are the existing routes
 * (POST /api/edit-proposals/:id/accept and /reject, routes/projectEditPreview.ts). The model is
 * given the fix instruction, while the proposal keeps the short label from describeFixForHistory,
 * so Accept writes "Check & fix: N issues (...)" as the history prompt.
 *
 * Previews cost us provider money, so this shares the edit preview rate limit (one bucket per
 * person for both routes).
 *
 * Errors: 403 upgrade_required, 403 plan_limit_reached, 404 project_not_found, 409 project_archived,
 * 409 revision_conflict (with currentRevision), 409 nothing_to_fix, 409 issues_not_found,
 * 409 edit_in_progress, 422 for legacy or invalid blueprints, 429 rate_limited.
 */

const projectIdSchema = z.uuid();

const fixPreviewSchema = z.strictObject({
  baseRevision: z.number().int().positive(),
  issueIds: z.array(z.string().min(1).max(200)).min(1).max(60).optional(),
  model: z.string().min(1).max(100).optional(),
});

const router = Router();

router.post(
  "/projects/:projectId/fix/preview",
  requireAuth,
  editPreviewLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    // Paid tiers only, checked first so a free user never reaches the model path.
    assertPaidEditTier(user.tier);

    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;
    const input = parseBody(fixPreviewSchema, req.body);

    // The project must be yours. Same 404 either way, so ids can't be probed.
    const [project] = await db
      .select({ status: projects.status, latestBlueprint: projects.latestBlueprint })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    if (project.status !== "active") {
      throw new HttpError(409, "project_archived", "This project is archived. Restore it to edit it.");
    }

    // Same gate as chat edits: legacy V1 and invalid blueprints stop here with a 422.
    const editable = assertEditableBlueprint(project.latestBlueprint);

    // The problems were found on a specific revision. If it moved, the person must re-check.
    if (editable.data.revision !== input.baseRevision) {
      sendRevisionConflict(res, editable.data.revision);
      return;
    }

    const report = checkBlueprintHealth(editable.data);
    const batch = selectFixBatch(report, input.issueIds);
    if (batch.length === 0) {
      if (input.issueIds !== undefined && report.total > 0) {
        throw new HttpError(
          409,
          "issues_not_found",
          "Those problems are no longer in the blueprint. Run the check again.",
        );
      }
      throw new HttpError(409, "nothing_to_fix", "No problems found. There is nothing to fix.");
    }

    const result = await createEditPreview({
      user: { id: user.id, tier: user.tier },
      projectId,
      instruction: normalizeInstruction(buildFixInstruction(batch)),
      historyPrompt: describeFixForHistory(batch),
      baseRevision: input.baseRevision,
      model: input.model,
    });

    if (result.conflict || result.body === null) {
      sendRevisionConflict(res, result.currentRevision);
      return;
    }
    res.status(200).json({ ...result.body, issueIds: batch.map((issue) => issue.id) });
  }),
);

export default router;
