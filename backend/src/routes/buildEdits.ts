import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod/v4";
import { canAfford, ceilingFor, pricingFor, reserveCredits, settleFixCharge } from "../codegen/charge-store";
import { isChargingEnabled } from "../codegen/charging-flag";
import { callEdit } from "../codegen/edit-call";
import { editCostCapMicroUsd, editMaxTokens, maxEditsPerJob, MAX_INSTRUCTION_CHARS } from "../codegen/edit-limits";
import { editOpsSchema, type FileChange } from "../codegen/edit-ops";
import { proposeEdit } from "../codegen/edit-propose";
import {
  acceptEdit,
  countEdits,
  getEdit,
  hasOpenProposal,
  insertFailedAttempt,
  insertProposal,
  listEdits,
  loadFileMap,
  loadJobFor,
  loadSpecOf,
  rejectEdit,
  undoEdit,
  type DecisionResult,
} from "../codegen/edit-store";
import { isModeAAllowedFor, isModeAEnabled } from "../codegen/flags";
import { cleanPromptText } from "../codegen/guard";
import { buildFixLimiter, dailySpendGate, pauseGate } from "../codegen/guard-gates";
import { getGenerator } from "../codegen/generator";
import { registerBuiltinGenerators } from "../codegen/generators";
import { resolveSmallEditModel } from "../codegen/models";
import type { BuildTarget } from "../codegen/spec-schema";
import type { BuildEditRow } from "../db/schema/build-edits";
import { HttpError, asyncHandler, isUniqueViolation, parseBody } from "../lib/http";
import { InsufficientTokensError } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateLimiter, generateStatusLimiter } from "../middleware/rateLimit";

/**
 * Mode A, phase 17: chat fixes on a finished build. The person describes a change, the AI proposes file
 * edits, the person looks at them and accepts or rejects. Accepted fixes change the stored files and can be
 * undone, newest first.
 *
 *   POST /api/build/jobs/:id/edits                      { instruction, paths? } -> proposes a fix (one paid AI call, at most two)
 *   GET  /api/build/jobs/:id/edits                                              -> the history of fixes of this build
 *   POST /api/build/jobs/:id/edits/:editId/accept                               -> applies the proposed fix
 *   POST /api/build/jobs/:id/edits/:editId/reject                               -> drops it
 *   POST /api/build/jobs/:id/edits/:editId/undo                                 -> takes back the newest accepted fix
 *
 * Same gate as the other Mode A routes (off by default, 404 for everyone else). Limits are in
 * codegen/edit-limits.ts. Nobody is charged yet (phase 19): every paid call is saved with its tokens.
 */

const flagGate: RequestHandler = (_req, _res, next) => {
  if (isModeAEnabled()) next();
  else next("route");
};

const allowlistGate: RequestHandler = (req, _res, next) => {
  const { user } = getAuth(req);
  if (isModeAAllowedFor({ id: user.id, email: user.email })) next();
  else next("route");
};

const gate: RequestHandler[] = [flagGate, requireAuth, allowlistGate];

const jobParams = z.object({ id: z.uuid() });
const editParams = z.object({ id: z.uuid(), editId: z.uuid() });
const proposeBody = z.strictObject({
  instruction: z
    .string()
    .min(1)
    .max(MAX_INSTRUCTION_CHARS * 2),
  paths: z.array(z.string().min(1).max(200)).max(8).optional(),
});

registerBuiltinGenerators();

function present(edit: BuildEditRow) {
  const ops = editOpsSchema.safeParse(edit.ops);
  return {
    id: edit.id,
    status: edit.status,
    instruction: edit.instruction,
    summary: edit.summary,
    note: edit.note,
    changes: edit.changes as FileChange[],
    ...(ops.success ? { ops: ops.data } : {}),
    attempts: edit.attempts,
    tokens: { input: edit.inputTokens, output: edit.outputTokens, cacheWrite: edit.cacheWriteTokens, cacheRead: edit.cacheReadTokens },
    costUsdUpperBound: edit.costMicroUsd / 1_000_000,
    ...(edit.status === "failed" ? { error: { code: edit.errorCode, message: edit.errorMessage } } : {}),
    createdAt: edit.createdAt,
    decidedAt: edit.decidedAt,
  };
}

function respond(res: Response, result: DecisionResult): void {
  if (!result.ok) throw new HttpError(result.status, result.code, result.message);
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, edit: present(result.edit), changes: result.changes });
}

/** The most this fix may spend: the cap of the model it will really run on. */
async function fixWorstCaseMicroUsd(req: Request): Promise<number> {
  const { user } = getAuth(req);
  const jobId = z.uuid().safeParse(req.params.id);
  const job = jobId.success ? await loadJobFor(user.id, jobId.data) : undefined;
  const model = job === undefined ? undefined : resolveSmallEditModel(process.env, { modelId: job.model, tier: user.tier });
  return editCostCapMicroUsd(process.env, model?.id);
}

async function ownedJob(userId: string, jobId: string) {
  const job = await loadJobFor(userId, jobId);
  if (job === undefined) throw new HttpError(404, "not_found", "That build doesn't exist.");
  return job;
}

const router = Router();

router.post(
  "/build/jobs/:id/edits",
  ...gate,
  pauseGate,
  buildFixLimiter,
  generateLimiter,
  dailySpendGate(fixWorstCaseMicroUsd),
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(jobParams, req.params);
    const parsedBody = parseBody(proposeBody, req.body);
    // Phase 21: invisible characters can hide instructions from a human reader, so they never reach the model.
    const body = { ...parsedBody, instruction: cleanPromptText(parsedBody.instruction) };
    if (body.instruction === "") throw new HttpError(400, "instruction_empty", "Say what you want changed.");

    const job = await ownedJob(user.id, id);
    if (job.status !== "completed") throw new HttpError(409, "job_not_ready", "Only a finished build can be changed.");
    const target = job.target as BuildTarget;
    const model = resolveSmallEditModel(process.env, { modelId: job.model, tier: user.tier });
    if (model === undefined) throw new HttpError(503, "model_unavailable", "The AI engine for fixes isn't available right now.");
    if ((await countEdits(job.id)) >= maxEditsPerJob()) {
      throw new HttpError(429, "edit_limit_reached", "This build has used all of its fixes. Start a new build for bigger changes.");
    }
    // Checked before the paid call, so a second request does not spend money for a fix that cannot be saved.
    if (await hasOpenProposal(job.id)) throw new HttpError(409, "edit_open", "Accept or reject the fix that is waiting first.");
    const spec = await loadSpecOf(job.specId);
    if (spec === undefined) throw new HttpError(409, "spec_missing", "The build spec for this build could not be found.");

    // Charging (phase 19, part 2). Off unless MODE_A_CHARGING is on. The ceiling is reserved first and settled
    // after: a proposal the person received keeps its real cost, an attempt that gave nothing is refunded.
    let chargeId: string | undefined;
    if (isChargingEnabled()) {
      const pricing = pricingFor(user.tier);
      const ceiling = ceilingFor("fix", pricing, model.id);
      if (!(await canAfford(user.id, ceiling))) {
        throw new HttpError(
          402,
          "insufficient_credits",
          `A fix needs up to ${ceiling} credits free before it can start. You don't have enough.`,
        );
      }
      try {
        chargeId = (await reserveCredits({ userId: user.id, jobId: job.id, kind: "fix", credits: ceiling, pricing })).id;
      } catch (error) {
        if (error instanceof InsufficientTokensError) {
          throw new HttpError(
            402,
            "insufficient_credits",
            `A fix needs up to ${ceiling} credits free before it can start. You don't have enough.`,
          );
        }
        console.error("[build/edit] could not reserve credits", error);
        throw new HttpError(503, "charge_unavailable", "Couldn't start the fix. Try again in a moment.");
      }
    }
    let outcome: "completed" | "failed" = "failed";
    let costMicroUsd = 0;
    let row: BuildEditRow;
    try {
      const files = await loadFileMap(job.id);
      const result = await proposeEdit({
        target,
        spec,
        files,
        instruction: body.instruction,
        ...(body.paths === undefined ? {} : { namedPaths: body.paths }),
        model: { apiModelId: model.apiModelId, rates: model.rates },
        generator: getGenerator(target),
        maxTokens: editMaxTokens(),
        capMicroUsd: editCostCapMicroUsd(process.env, model.id),
        call: callEdit,
      });

      const base = {
        userId: user.id,
        jobId: job.id,
        instruction: body.instruction.trim().slice(0, MAX_INSTRUCTION_CHARS),
        model: model.id,
        usage: result.usage,
        costMicroUsd: result.costMicroUsd,
      };
      if (!result.ok) {
        const paid =
          result.usage.inputTokens + result.usage.outputTokens + result.usage.cacheWriteTokens + result.usage.cacheReadTokens > 0;
        if (paid) await insertFailedAttempt({ ...base, attempts: 1, errorCode: result.code, errorMessage: result.message });
        throw new HttpError(result.status, result.code, result.message);
      }

      try {
        row = await insertProposal({
          ...base,
          attempts: result.attempts,
          summary: result.summary,
          note: result.note,
          ops: result.ops,
          changes: result.changes,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          await insertFailedAttempt({
            ...base,
            attempts: result.attempts,
            errorCode: "edit_open",
            errorMessage: "Another fix was already waiting.",
          });
          throw new HttpError(409, "edit_open", "Accept or reject the fix that is waiting first.");
        }
        throw error;
      }
      outcome = "completed";
      costMicroUsd = result.costMicroUsd;
    } finally {
      if (chargeId !== undefined) {
        try {
          await settleFixCharge(chargeId, outcome, costMicroUsd);
        } catch (error) {
          // Left reserved on purpose: reconcileCharges refunds or settles it on the person's next request.
          console.error("[build/edit] could not settle the charge", error);
        }
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ success: true, edit: present(row) });
  }),
);

router.get(
  "/build/jobs/:id/edits",
  ...gate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const { id } = parseBody(jobParams, req.params);
    const job = await ownedJob(user.id, id);
    const rows = await listEdits(job.id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, editsLeft: Math.max(0, maxEditsPerJob() - rows.length), edits: rows.map(present) });
  }),
);

async function decide(req: Request, res: Response, action: "accept" | "reject" | "undo"): Promise<void> {
  const { user } = getAuth(req);
  const { id, editId } = parseBody(editParams, req.params);
  const job = await ownedJob(user.id, id);
  const edit = await getEdit(user.id, job.id, editId);
  if (edit === undefined) throw new HttpError(404, "edit_not_found", "That fix doesn't exist.");
  if (action === "accept") respond(res, await acceptEdit(user.id, job.id, editId, job.target as BuildTarget));
  else if (action === "reject") respond(res, await rejectEdit(user.id, job.id, editId));
  else respond(res, await undoEdit(user.id, job.id, editId));
}

for (const action of ["accept", "reject", "undo"] as const) {
  router.post(
    `/build/jobs/:id/edits/:editId/${action}`,
    ...gate,
    generateStatusLimiter,
    asyncHandler((req: Request, res: Response) => decide(req, res, action)),
  );
}

export default router;
