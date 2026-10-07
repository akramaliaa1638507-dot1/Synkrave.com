import { and, eq, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../config/models";
import { getPlan } from "../config/plans";
import { db, generationHistory, projects } from "../db";
import {
  BlueprintEditError,
  assertEditableBlueprint,
  editBlueprint,
  estimateEditWorstCaseUsage,
  normalizeInstruction,
  type EditBlueprintOutcome,
} from "../lib/blueprint-edit";
import { computeEditCharge, estimateMaxEditCredits, type EditTokenUsage } from "../lib/edit-pricing";
import { failStalePendingRuns } from "../lib/generationQuota";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { InsufficientTokensError, consumeTokens, getTokenBalance, refundGeneration } from "../lib/tokenWallet";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * POST /api/projects/:projectId/edit  (Phase 3 Step 1: chat-based blueprint edits)
 *
 * Request:  { instruction: string, baseRevision: number, model?: string }
 * Success:  { success, changed, generationId, projectId, kind, revision, summary, applied,
 *             attempts, creditsCharged, blueprint }
 *
 * Order of events, and why:
 *   1. Gates that cost nothing: paid tier, valid input, project is yours, blueprint is a
 *      valid V2 one, baseRevision matches (409), model is runnable, balance covers the
 *      worst case.
 *   2. Insert a `pending` generation_history row (the audit trail for this edit).
 *   3. Call the model. Nothing has been charged yet, so a model failure needs no refund.
 *   4. No-op patch: log it, charge nothing, save nothing.
 *   5. Real change: charge the exact token cost, then save with a compare-and-swap on the
 *      revision inside the same transaction that completes the history row. If another tab
 *      saved first, the charge is refunded and the caller gets a 409.
 *
 * Billing detail: the wallet is charged the precise credits, but generation_history.run_cost
 * is clamped to 1..20 because of the generation_history_run_cost_range CHECK constraint.
 * generation_token_draws is the real ledger of what was taken from the wallet.
 *
 * Chat history: the model's one-line summary of each finished edit is stored in
 * generation_history.edit_summary (null when the model gave none, and for failed edits),
 * so a project's chat can be shown again after the app is reopened.
 */

const MAX_RUN_COST_ROW = 20;
const MIN_RUN_COST_ROW = 1;
const MICRO = 1_000_000;
const MAX_EDIT_SUMMARY_CHARS = 1000;

const projectIdSchema = z.uuid();

const editSchema = z.strictObject({
  instruction: z.string(),
  baseRevision: z.number().int().positive(),
  model: z.string().min(1).max(100).optional(),
});

const router = Router();

function clampRunCost(credits: number): number {
  return Math.min(MAX_RUN_COST_ROW, Math.max(MIN_RUN_COST_ROW, credits));
}

/** The summary as stored: trimmed, capped to the column's CHECK limit, null when empty. */
function summaryOrNull(summary: string): string | null {
  const trimmed = summary.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, MAX_EDIT_SUMMARY_CHARS);
}

/** 409 body keeps the usual error shape and adds currentRevision so the app can reload. */
function sendRevisionConflict(res: Response, currentRevision: number): void {
  res.status(409).json({
    error: {
      code: "revision_conflict",
      message: "This blueprint was changed somewhere else. Reload it and try your edit again.",
      currentRevision,
    },
  });
}

/** Provider cost in micro-USD for the history row. Never throws: logging must not hide the real error. */
function costMicroUsdOrNull(apiModelId: string, usage: EditTokenUsage | undefined): number | null {
  if (usage === undefined) {
    return null;
  }
  try {
    return Math.round(computeEditCharge(apiModelId, usage).providerCostUsd * MICRO);
  } catch {
    return null;
  }
}

/** Marks the pending row failed. Swallows its own errors so the original failure is the one the caller sees. */
async function markFailed(
  generationId: string,
  apiModelId: string,
  message: string,
  usage: EditTokenUsage | undefined,
): Promise<void> {
  try {
    await db
      .update(generationHistory)
      .set({
        status: "failed",
        errorMessage: message.slice(0, 500),
        completedAt: new Date(),
        ...(usage !== undefined
          ? {
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              costMicroUsd: costMicroUsdOrNull(apiModelId, usage),
            }
          : {}),
      })
      .where(eq(generationHistory.id, generationId));
  } catch (error) {
    console.error("[project-edit] could not mark run failed", { generationId, error });
  }
}

async function safeRefund(generationId: string): Promise<void> {
  try {
    await refundGeneration(generationId);
  } catch (error) {
    // A failed refund must be loud: someone has to fix this balance by hand.
    console.error("[project-edit] REFUND FAILED, fix balance manually", { generationId, error });
  }
}

async function readCurrentRevision(projectId: string, userId: string): Promise<number> {
  const [row] = await db
    .select({ revision: sql<number | null>`(${projects.latestBlueprint} ->> 'revision')::int` })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return Number(row?.revision ?? 1);
}

router.post(
  "/projects/:projectId/edit",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    // 1a. Paid tiers only. Free gets a clear upgrade signal instead of a generic 403.
    if (getPlan(user.tier).limit.kind !== "monthly") {
      throw new HttpError(403, "upgrade_required", "Chat edits are available on paid plans. Upgrade to edit your blueprint by chat.");
    }

    // 1b. Input.
    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    const projectId = parsedId.data;
    const input = parseBody(editSchema, req.body);
    const instruction = normalizeInstruction(input.instruction);

    // 1c. The project must exist and belong to this user. Same 404 either way, so ids can't be probed.
    const [project] = await db
      .select({
        id: projects.id,
        status: projects.status,
        latestBlueprint: projects.latestBlueprint,
      })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    if (project.status !== "active") {
      throw new HttpError(409, "project_archived", "This project is archived. Restore it to edit it.");
    }

    // 1d. Legacy V1 and broken blueprints are rejected here (422), before any model call.
    const editable = assertEditableBlueprint(project.latestBlueprint);

    // 1e. Strict version control: the tab must be looking at the latest revision.
    if (editable.data.revision !== input.baseRevision) {
      sendRevisionConflict(res, editable.data.revision);
      return;
    }

    // 1f. Model.
    const runnableModel = getRunnableModel(input.model ?? DEFAULT_MODEL_ID);
    if (runnableModel === undefined) {
      throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
    }
    const apiModelId = runnableModel.apiModelId;

    // 1g. Balance check against the worst case. Reads only, deducts nothing. Pricing that isn't
    // configured fails closed here with a 500, before any model spend.
    await failStalePendingRuns(user.id);
    const worstCase = estimateEditWorstCaseUsage(editable, instruction);
    const maxCredits = estimateMaxEditCredits(apiModelId, worstCase.inputTokens, worstCase.outputTokens);
    const balance = await getTokenBalance(user.id);
    if (balance < maxCredits) {
      throw new HttpError(
        403,
        "plan_limit_reached",
        `You don't have enough credits for this edit. You have ${balance} left and an edit can need up to ${maxCredits}.`,
      );
    }

    // 2. Audit row. runCost is a placeholder until the real cost is known.
    const [row] = await db
      .insert(generationHistory)
      .values({
        userId: user.id,
        projectId,
        templateId: null,
        tierAtGeneration: user.tier,
        prompt: instruction,
        model: runnableModel.id,
        status: "pending",
        runCost: MIN_RUN_COST_ROW,
      })
      .returning({ id: generationHistory.id });
    if (row === undefined) {
      throw new HttpError(500, "internal_error", "Could not start the edit.");
    }
    const generationId = row.id;

    // 3. Model call. Nothing is charged yet, so a failure only needs the row closed out.
    let outcome: EditBlueprintOutcome;
    try {
      outcome = await editBlueprint({ apiModelId, blueprint: project.latestBlueprint, instruction });
    } catch (error) {
      const usage = error instanceof BlueprintEditError ? error.usage : undefined;
      const message = error instanceof HttpError ? error.message : "The AI engine failed to edit the blueprint.";
      await markFailed(generationId, apiModelId, message, usage);
      throw error;
    }

    // 4 and 5. Settle: price it, charge it, save it.
    let charged = false;
    try {
      const charge = computeEditCharge(apiModelId, outcome.usage);
      const costMicroUsd = Math.round(charge.providerCostUsd * MICRO);
      const editSummary = summaryOrNull(outcome.summary);

      // No-op: the provider cost us money, the customer pays nothing and nothing is saved.
      if (!outcome.changed) {
        await db
          .update(generationHistory)
          .set({
            status: "completed",
            blueprint: outcome.blueprint,
            editSummary,
            inputTokens: outcome.usage.inputTokens,
            outputTokens: outcome.usage.outputTokens,
            costMicroUsd,
            runCost: MIN_RUN_COST_ROW,
            completedAt: new Date(),
          })
          .where(eq(generationHistory.id, generationId));

        res.status(200).json({
          success: true,
          changed: false,
          generationId,
          projectId,
          kind: outcome.kind,
          revision: outcome.revision,
          summary: outcome.summary,
          applied: 0,
          attempts: outcome.attempts,
          creditsCharged: 0,
          blueprint: outcome.blueprint,
        });
        return;
      }

      // Real change: charge the precise amount first, then save.
      await consumeTokens(user.id, generationId, charge.credits);
      charged = true;

      const saved = await db.transaction(async (tx) => {
        // Compare-and-swap. Matches only if the stored revision is still the one we edited.
        const updated = await tx
          .update(projects)
          .set({ latestBlueprint: outcome.blueprint })
          .where(
            and(
              eq(projects.id, projectId),
              eq(projects.userId, user.id),
              eq(projects.status, "active"),
              sql`coalesce((${projects.latestBlueprint} ->> 'revision')::int, 1) = ${editable.data.revision}`,
            ),
          )
          .returning({ id: projects.id });
        if (updated.length === 0) {
          return false;
        }

        await tx
          .update(generationHistory)
          .set({
            status: "completed",
            blueprint: outcome.blueprint,
            editSummary,
            inputTokens: outcome.usage.inputTokens,
            outputTokens: outcome.usage.outputTokens,
            costMicroUsd,
            runCost: clampRunCost(charge.credits),
            completedAt: new Date(),
          })
          .where(eq(generationHistory.id, generationId));
        return true;
      });

      if (!saved) {
        // Another tab saved while the model was working. Give the credits back.
        await safeRefund(generationId);
        charged = false;
        await markFailed(generationId, apiModelId, "Blueprint changed while the edit was running.", outcome.usage);
        sendRevisionConflict(res, await readCurrentRevision(projectId, user.id));
        return;
      }

      res.status(200).json({
        success: true,
        changed: true,
        generationId,
        projectId,
        kind: outcome.kind,
        revision: outcome.revision,
        summary: outcome.summary,
        applied: outcome.applied,
        attempts: outcome.attempts,
        creditsCharged: charge.credits,
        blueprint: outcome.blueprint,
      });
    } catch (error) {
      if (charged) {
        await safeRefund(generationId);
      }
      const failure =
        error instanceof InsufficientTokensError
          ? new HttpError(
              403,
              "plan_limit_reached",
              `You don't have enough credits for this edit. You have ${error.available} left.`,
            )
          : error;
      const message = failure instanceof HttpError ? failure.message : "The edit couldn't be saved.";
      await markFailed(generationId, apiModelId, message, outcome.usage);
      throw failure;
    }
  }),
);

export default router;
