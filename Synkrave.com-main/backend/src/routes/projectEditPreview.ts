import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { normalizeInstruction } from "../lib/blueprint-edit";
import { acceptEditProposal, createEditPreview, estimateEdit, rejectEditProposal } from "../lib/edit-proposals";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertPaidEditTier, sendRevisionConflict } from "../lib/run-paid-edit";
import { getAuth, requireAuth } from "../middleware/auth";
import { editEstimateLimiter, editPreviewLimiter } from "../middleware/rateLimit";

/**
 * Edit preview (Phase D, step 8). The two-step version of POST /api/projects/:projectId/edit,
 * which still works as before. Read the header comment in lib/edit-proposals.ts for the rules.
 *
 *   POST /api/projects/:projectId/edit/estimate  { instruction, model? }
 *        -> { success, maxCredits, balance, enough }       no model call, nothing stored
 *   POST /api/projects/:projectId/edit/preview   { instruction, baseRevision, model? }
 *        -> { success, changed, proposalId, baseRevision, revision, summary, applied, attempts,
 *             credits, expiresAt, blueprint, projectId, kind }
 *        Runs the model. Saves nothing and charges nothing. changed false: no proposal.
 *   POST /api/edit-proposals/:proposalId/accept
 *        -> { success, replayed, generationId, projectId, kind, revision, summary,
 *             creditsCharged, blueprint }                  charges and saves
 *   POST /api/edit-proposals/:proposalId/reject
 *        -> { success, status }
 *
 * Errors: 403 upgrade_required (free plan), 403 plan_limit_reached, 404 project_not_found or
 * proposal_not_found, 409 project_archived, 409 revision_conflict (with currentRevision),
 * 409 edit_in_progress, 409 proposal_in_progress, 409 proposal_rejected,
 * 409 proposal_already_accepted, 410 proposal_expired, 422 for legacy or invalid blueprints,
 * 429 rate_limited (previews cost us money, so they are limited per person).
 */

const idSchema = z.uuid();

const estimateSchema = z.strictObject({
  instruction: z.string(),
  model: z.string().min(1).max(100).optional(),
});

const previewSchema = z.strictObject({
  instruction: z.string(),
  baseRevision: z.number().int().positive(),
  model: z.string().min(1).max(100).optional(),
});

function readProjectId(req: Request): string {
  const parsed = idSchema.safeParse(req.params["projectId"]);
  if (!parsed.success) {
    throw new HttpError(404, "project_not_found", "Project not found.");
  }
  return parsed.data;
}

function readProposalId(req: Request): string {
  const parsed = idSchema.safeParse(req.params["proposalId"]);
  if (!parsed.success) {
    throw new HttpError(404, "proposal_not_found", "This preview was not found.");
  }
  return parsed.data;
}

const router = Router();

router.post(
  "/projects/:projectId/edit/estimate",
  requireAuth,
  editEstimateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    assertPaidEditTier(user.tier);
    const projectId = readProjectId(req);
    const input = parseBody(estimateSchema, req.body);
    const estimate = await estimateEdit({
      user: { id: user.id, tier: user.tier },
      projectId,
      instruction: normalizeInstruction(input.instruction),
      model: input.model,
    });
    res.status(200).json({ success: true, ...estimate });
  }),
);

router.post(
  "/projects/:projectId/edit/preview",
  requireAuth,
  editPreviewLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    assertPaidEditTier(user.tier);
    const projectId = readProjectId(req);
    const input = parseBody(previewSchema, req.body);
    const result = await createEditPreview({
      user: { id: user.id, tier: user.tier },
      projectId,
      instruction: normalizeInstruction(input.instruction),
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

router.post(
  "/edit-proposals/:proposalId/accept",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    assertPaidEditTier(user.tier);
    const result = await acceptEditProposal({ user: { id: user.id, tier: user.tier }, proposalId: readProposalId(req) });
    if (result.conflict) {
      sendRevisionConflict(res, result.currentRevision);
      return;
    }
    res.status(200).json(result.body);
  }),
);

router.post(
  "/edit-proposals/:proposalId/reject",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const result = await rejectEditProposal({ userId: user.id, proposalId: readProposalId(req) });
    res.status(200).json(result);
  }),
);

export default router;
