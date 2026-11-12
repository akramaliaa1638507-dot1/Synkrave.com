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
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertPaidEditTier, runPaidEdit, sendRevisionConflict } from "../lib/run-paid-edit";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * POST /api/projects/:projectId/fix  (Phase 3 Bug Fixer, step B: the paid AI fix)
 *
 * Request:  { baseRevision: number, issueIds?: string[], model?: string }
 * Success:  the same body as POST /edit ({ success, changed, generationId, projectId, kind,
 *           revision, summary, applied, attempts, creditsCharged, blueprint }) plus
 *           issueIds: the ids of the problems this run worked on.
 *
 * How it works, and why:
 *   - The problems are found HERE, on the server, from the saved blueprint. The client never
 *     sends problem text. `issueIds` (from GET /check) is only a filter over what the server
 *     just found, so an unknown or stale id is ignored and can never reach the model.
 *   - The AI instruction is built from the issues' fixed `fix` wording, which contains item ids
 *     only, never blueprint text.
 *   - One run works on at most MAX_FIX_ISSUES problems (errors first), to keep the patch small.
 *     Run the check again afterwards to see what is left.
 *   - Nothing to fix means no model call and no cost (409 nothing_to_fix).
 *   - Billing, the baseRevision conflict (409), no-op = free, refund on failure and the
 *     generation_history audit row are all handled by runPaidEdit(), the same code chat edits
 *     use. The history row's prompt reads "Check & fix: N issues (...)" and the model's
 *     one-line summary is stored in edit_summary, so the run shows up in the project's
 *     "Previous changes" like any other edit. No database change is needed.
 *
 * Errors: 403 upgrade_required, 403 plan_limit_reached, 404 project_not_found,
 * 409 project_archived, 409 revision_conflict (with currentRevision), 409 nothing_to_fix,
 * 409 issues_not_found, 422 for legacy or invalid blueprints.
 */

const projectIdSchema = z.uuid();

const fixSchema = z.strictObject({
  baseRevision: z.number().int().positive(),
  issueIds: z.array(z.string().min(1).max(200)).min(1).max(60).optional(),
  model: z.string().min(1).max(100).optional(),
});

const router = Router();

router.post(
  "/projects/:projectId/fix",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    // Paid tiers only, checked first so a free user never reaches the model path.
    assertPaidEditTier(user.tier);

    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;
    const input = parseBody(fixSchema, req.body);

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

    const result = await runPaidEdit({
      user: { id: user.id, tier: user.tier },
      projectId,
      instruction: normalizeInstruction(buildFixInstruction(batch)),
      historyPrompt: describeFixForHistory(batch),
      baseRevision: input.baseRevision,
      model: input.model,
    });

    if (result.conflict) {
      sendRevisionConflict(res, result.currentRevision);
      return;
    }
    res.status(200).json({ ...result.body, issueIds: batch.map((issue) => issue.id) });
  }),
);

export default router;
