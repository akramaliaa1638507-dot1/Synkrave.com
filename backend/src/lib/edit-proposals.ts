import { and, eq, gt, lt, ne, or, sql } from "drizzle-orm";
import { DEFAULT_MODEL_ID, getRunnableModel, type RunnableModel } from "../config/models";
import { db, editProposals, generationHistory, projects } from "../db";
import type { EditProposalRow } from "../db/schema/edit-proposals";
import type { MembershipTier } from "../db/schema";
import {
  BlueprintEditError,
  assertEditableBlueprint,
  editBlueprint,
  estimateEditWorstCaseUsage,
  type EditBlueprintOutcome,
  type EditableBlueprint,
} from "./blueprint-edit";
import { computeEditCharge, estimateMaxEditCredits, type EditTokenUsage } from "./edit-pricing";
import { failureDetail } from "./failure-detail";
import { failStalePendingRuns } from "./generationQuota";
import { HttpError } from "./http";
import { clampRunCost, costMicroUsdOrNull, markFailed, readCurrentRevision, safeRefund, summaryOrNull } from "./run-paid-edit";
import { InsufficientTokensError, consumeTokens, getTokenBalance } from "./tokenWallet";

/**
 * Edit preview: the two-step version of a chat edit (Phase D, step 8).
 *
 *   estimate  What an edit could cost at most. No model call, nothing stored.
 *   preview   Runs the model and stores the result in edit_proposals. NOTHING is saved to the
 *             project and NO credits are taken. The provider cost of the preview is ours, which
 *             is why previews are rate limited (middleware/rateLimit.ts) and a balance that
 *             covers the worst case is required first.
 *   accept    The only step that takes credits and saves. See acceptEditProposal for the order.
 *   reject    Closes the preview. Nothing else happens.
 *
 * The older one-step pipeline in lib/run-paid-edit.ts is unchanged and still serves
 * POST /api/projects/:id/edit and /fix.
 *
 * One live preview per project (a partial unique index on edit_proposals). A newer preview closes
 * an older open one. An open preview expires after PROPOSAL_TTL_MINUTES. An Accept that dies
 * half way leaves the row "accepting"; after CLAIM_TIMEOUT_MINUTES another Accept may take over
 * (the orphaned history row is refunded by failStalePendingRuns like any timed-out run).
 */

export const PROPOSAL_TTL_MINUTES = 30;
const CLAIM_TIMEOUT_MINUTES = 2;
const OLD_ROW_DAYS = 7;
const MICRO = 1_000_000;

/* ------------------------------------------------------------------------ */
/* Shared helpers                                                            */
/* ------------------------------------------------------------------------ */

interface EditUser {
  readonly id: string;
  readonly tier: MembershipTier;
}

async function loadEditableProject(projectId: string, userId: string): Promise<{ latestBlueprint: unknown; editable: EditableBlueprint }> {
  const [project] = await db
    .select({ id: projects.id, status: projects.status, latestBlueprint: projects.latestBlueprint })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  if (project === undefined) {
    throw new HttpError(404, "project_not_found", "Project not found.");
  }
  if (project.status !== "active") {
    throw new HttpError(409, "project_archived", "This project is archived. Restore it to edit it.");
  }
  return { latestBlueprint: project.latestBlueprint, editable: assertEditableBlueprint(project.latestBlueprint) };
}

function resolveModel(modelId: string | undefined): RunnableModel {
  const runnable = getRunnableModel(modelId ?? DEFAULT_MODEL_ID);
  if (runnable === undefined) {
    throw new HttpError(403, "model_unavailable", "This AI engine isn't available yet. Pick a different one.");
  }
  return runnable;
}

function isUniqueViolation(error: unknown): boolean {
  const direct = (error as { code?: unknown } | null)?.code;
  const nested = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  return direct === "23505" || nested === "23505";
}

/* ------------------------------------------------------------------------ */
/* Estimate                                                                  */
/* ------------------------------------------------------------------------ */

export interface EditEstimate {
  /** The most this edit can cost. The real price is known after the preview. */
  readonly maxCredits: number;
  readonly balance: number;
  readonly enough: boolean;
}

export async function estimateEdit(input: {
  user: EditUser;
  projectId: string;
  instruction: string;
  model?: string | undefined;
}): Promise<EditEstimate> {
  const { editable } = await loadEditableProject(input.projectId, input.user.id);
  const runnable = resolveModel(input.model);
  const worst = estimateEditWorstCaseUsage(editable, input.instruction);
  const maxCredits = estimateMaxEditCredits(runnable.apiModelId, worst.inputTokens, worst.outputTokens, input.user.tier);
  const balance = await getTokenBalance(input.user.id);
  return { maxCredits, balance, enough: balance >= maxCredits };
}

/* ------------------------------------------------------------------------ */
/* Preview                                                                   */
/* ------------------------------------------------------------------------ */

export interface EditPreviewBody {
  readonly success: true;
  /** False when the model found nothing to change. Then there is no proposal and no cost. */
  readonly changed: boolean;
  readonly proposalId: string | null;
  readonly projectId: string;
  readonly kind: string;
  readonly baseRevision: number;
  readonly revision: number;
  readonly summary: string;
  readonly applied: number;
  readonly attempts: number;
  /** What Accept will take. 0 when nothing changed. */
  readonly credits: number;
  readonly expiresAt: string | null;
  readonly blueprint: unknown;
}

/**
 * Flat on purpose, like PaidEditResult in run-paid-edit.ts.
 * conflict true  -> send sendRevisionConflict(res, currentRevision); body is null.
 * conflict false -> send 200 with body.
 */
export interface EditPreviewResult {
  readonly conflict: boolean;
  readonly currentRevision: number;
  readonly body: EditPreviewBody | null;
}

async function recordPreviewHistory(args: {
  user: EditUser;
  projectId: string;
  instruction: string;
  modelId: string;
  apiModelId: string;
  usage: EditTokenUsage | undefined;
  failure: { message: string; detail: string | null } | null;
  completed: { blueprint: EditBlueprintOutcome["blueprint"]; summary: string | null } | null;
}): Promise<void> {
  try {
    const { user, usage } = args;
    const usageColumns =
      usage === undefined
        ? {}
        : {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            costMicroUsd: costMicroUsdOrNull(args.apiModelId, usage),
          };
    await db.insert(generationHistory).values({
      userId: user.id,
      projectId: args.projectId,
      templateId: null,
      tierAtGeneration: user.tier,
      prompt: args.instruction,
      model: args.modelId,
      runCost: 1,
      completedAt: new Date(),
      ...usageColumns,
      ...(args.failure !== null
        ? { status: "failed" as const, errorMessage: args.failure.message.slice(0, 500), errorDetail: args.failure.detail }
        : { status: "completed" as const, blueprint: args.completed?.blueprint, editSummary: args.completed?.summary ?? null }),
    });
  } catch (error) {
    // The audit row is a nice to have. It must never hide the real answer.
    console.error("[edit-preview] could not write the audit row", { error });
  }
}

export async function createEditPreview(input: {
  user: EditUser;
  projectId: string;
  /** What the model is told to do. */
  instruction: string;
  /**
   * Optional short label stored instead of `instruction` (edit_proposals.instruction, the audit
   * row, and so the history prompt written on Accept). Check & fix uses it so the history reads
   * "Check & fix: N issues (...)" while the model gets the long fix instruction.
   */
  historyPrompt?: string | undefined;
  baseRevision: number;
  model?: string | undefined;
}): Promise<EditPreviewResult> {
  const { user, projectId, instruction, baseRevision } = input;
  const storedInstruction = input.historyPrompt ?? instruction;

  // 1. Gates that cost nothing.
  const { latestBlueprint, editable } = await loadEditableProject(projectId, user.id);
  if (editable.data.revision !== baseRevision) {
    return { conflict: true, currentRevision: editable.data.revision, body: null };
  }
  const runnable = resolveModel(input.model);
  const apiModelId = runnable.apiModelId;

  await failStalePendingRuns(user.id);
  const worst = estimateEditWorstCaseUsage(editable, instruction);
  const maxCredits = estimateMaxEditCredits(apiModelId, worst.inputTokens, worst.outputTokens, user.tier);
  const balance = await getTokenBalance(user.id);
  if (balance < maxCredits) {
    throw new HttpError(
      403,
      "plan_limit_reached",
      `You don't have enough credits for this edit. You have ${balance} left and an edit can need up to ${maxCredits}.`,
    );
  }

  // An Accept that is running right now owns this project. Say so before paying for a model call.
  const [running] = await db
    .select({ id: editProposals.id })
    .from(editProposals)
    .where(
      and(
        eq(editProposals.projectId, projectId),
        eq(editProposals.status, "accepting"),
        gt(editProposals.claimedAt, sql`now() - make_interval(mins => ${CLAIM_TIMEOUT_MINUTES})`),
      ),
    );
  if (running !== undefined) {
    throw new HttpError(409, "edit_in_progress", "Another change to this project is being saved. Try again in a moment.");
  }

  // 2. Model call. Nothing is charged to the person.
  let outcome: EditBlueprintOutcome;
  try {
    outcome = await editBlueprint({ apiModelId, blueprint: latestBlueprint, instruction });
  } catch (error) {
    await recordPreviewHistory({
      user,
      projectId,
      instruction: storedInstruction,
      modelId: runnable.id,
      apiModelId,
      usage: error instanceof BlueprintEditError ? error.usage : undefined,
      failure: {
        message: error instanceof HttpError ? error.message : "The AI engine failed to edit the blueprint.",
        detail: failureDetail(error),
      },
      completed: null,
    });
    throw error;
  }

  const charge = computeEditCharge(apiModelId, outcome.usage, user.tier);
  const costMicroUsd = Math.round(charge.providerCostUsd * MICRO);
  const summary = outcome.summary;

  // 3. Nothing to change: no proposal, no charge. The provider cost is logged for the admin.
  if (!outcome.changed) {
    await recordPreviewHistory({
      user,
      projectId,
      instruction: storedInstruction,
      modelId: runnable.id,
      apiModelId,
      usage: outcome.usage,
      failure: null,
      completed: { blueprint: outcome.blueprint, summary: summaryOrNull(summary) },
    });
    return {
      conflict: false,
      currentRevision: outcome.revision,
      body: {
        success: true,
        changed: false,
        proposalId: null,
        projectId,
        kind: outcome.kind,
        baseRevision,
        revision: outcome.revision,
        summary,
        applied: 0,
        attempts: outcome.attempts,
        credits: 0,
        expiresAt: null,
        blueprint: outcome.blueprint,
      },
    };
  }

  // 4. Store the proposal. A newer preview closes an older open one; a stuck "accepting" row is expired.
  let created: { id: string; expiresAt: Date } | undefined;
  try {
    created = await db.transaction(async (tx: any) => {
      await tx
        .update(editProposals)
        .set({ status: "rejected", decidedAt: sql`now()` })
        .where(and(eq(editProposals.projectId, projectId), eq(editProposals.userId, user.id), eq(editProposals.status, "open")));
      await tx
        .update(editProposals)
        .set({ status: "expired", claimedAt: null })
        .where(
          and(
            eq(editProposals.projectId, projectId),
            eq(editProposals.userId, user.id),
            eq(editProposals.status, "accepting"),
            lt(editProposals.claimedAt, sql`now() - make_interval(mins => ${CLAIM_TIMEOUT_MINUTES})`),
          ),
        );
      const [row] = await tx
        .insert(editProposals)
        .values({
          userId: user.id,
          projectId,
          baseRevision,
          revision: outcome.revision,
          instruction: storedInstruction,
          model: runnable.id,
          kind: outcome.kind,
          blueprint: outcome.blueprint as unknown as Record<string, unknown>,
          summary,
          applied: outcome.applied,
          inputTokens: outcome.usage.inputTokens,
          outputTokens: outcome.usage.outputTokens,
          costMicroUsd,
          credits: charge.credits,
          status: "open",
          expiresAt: sql`now() + make_interval(mins => ${PROPOSAL_TTL_MINUTES})`,
        })
        .returning({ id: editProposals.id, expiresAt: editProposals.expiresAt });
      return row;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "edit_in_progress", "Another change to this project is being saved. Try again in a moment.");
    }
    throw error;
  }
  if (created === undefined) {
    throw new HttpError(500, "internal_error", "Could not store the preview.");
  }

  // Best effort housekeeping: this person's rows older than a week (history keeps what was accepted).
  try {
    await db
      .delete(editProposals)
      .where(
        and(
          eq(editProposals.userId, user.id),
          ne(editProposals.status, "accepting"),
          lt(editProposals.createdAt, sql`now() - make_interval(days => ${OLD_ROW_DAYS})`),
        ),
      );
  } catch (error) {
    console.error("[edit-preview] cleanup of old previews failed", { error });
  }

  return {
    conflict: false,
    currentRevision: outcome.revision,
    body: {
      success: true,
      changed: true,
      proposalId: created.id,
      projectId,
      kind: outcome.kind,
      baseRevision,
      revision: outcome.revision,
      summary,
      applied: outcome.applied,
      attempts: outcome.attempts,
      credits: charge.credits,
      expiresAt: new Date(created.expiresAt).toISOString(),
      blueprint: outcome.blueprint,
    },
  };
}

/* ------------------------------------------------------------------------ */
/* Accept                                                                    */
/* ------------------------------------------------------------------------ */

export interface EditAcceptBody {
  readonly success: true;
  /** True when this Accept had already been done: nothing was saved or charged this time. */
  readonly replayed: boolean;
  readonly generationId: string;
  readonly projectId: string;
  readonly kind: string;
  readonly revision: number;
  readonly summary: string;
  readonly creditsCharged: number;
  readonly blueprint: unknown;
}

export interface EditAcceptResult {
  readonly conflict: boolean;
  readonly currentRevision: number;
  readonly body: EditAcceptBody | null;
}

async function releaseClaim(proposalId: string, status: "open" | "stale"): Promise<void> {
  try {
    await db
      .update(editProposals)
      .set({ status, claimedAt: null })
      .where(and(eq(editProposals.id, proposalId), eq(editProposals.status, "accepting")));
  } catch (error) {
    console.error("[edit-preview] could not release the claim", { proposalId, error });
  }
}

function replayBody(row: EditProposalRow, generationId: string): EditAcceptBody {
  return {
    success: true,
    replayed: true,
    generationId,
    projectId: row.projectId,
    kind: row.kind,
    revision: row.revision,
    summary: row.summary,
    creditsCharged: row.credits,
    blueprint: row.blueprint,
  };
}

/** The claim did not succeed. Work out why from the row as it is now. */
async function explainFailedClaim(proposalId: string, userId: string): Promise<EditAcceptResult> {
  const [row] = await db
    .select()
    .from(editProposals)
    .where(and(eq(editProposals.id, proposalId), eq(editProposals.userId, userId)));
  if (row === undefined) {
    throw new HttpError(404, "proposal_not_found", "This preview was not found.");
  }
  switch (row.status) {
    case "accepted":
      if (row.generationId !== null) {
        return { conflict: false, currentRevision: row.revision, body: replayBody(row, row.generationId) };
      }
      throw new HttpError(409, "proposal_in_progress", "This change is already being saved.");
    case "accepting":
      throw new HttpError(409, "proposal_in_progress", "This change is already being saved.");
    case "rejected":
      throw new HttpError(409, "proposal_rejected", "You rejected this preview. Ask for the change again.");
    case "stale":
      return { conflict: true, currentRevision: await readCurrentRevision(row.projectId, userId), body: null };
    default:
      throw new HttpError(410, "proposal_expired", "This preview expired. Ask for the change again.");
  }
}

/**
 * Accept: the only step that charges and saves.
 *
 *   1. Claim the proposal with ONE atomic update (open, or an old stuck "accepting", and not
 *      expired). Two Accepts at the same moment cannot both win. The loser gets the finished
 *      result when the winner is done (replayed), or 409 proposal_in_progress while it runs.
 *   2. Project gates: it still exists, is active, and is still at base_revision. A newer
 *      version means the proposal is "stale": nothing is charged, 409 revision_conflict.
 *   3. Balance covers the credits shown in the preview.
 *   4. Pending history row, charge the credits, then in one transaction: compare-and-swap the
 *      project's blueprint on the revision, complete the history row, mark the proposal accepted.
 *      If the swap loses, the charge is refunded and the proposal becomes stale.
 *   Any other failure refunds and puts the proposal back to "open" so the person can try again.
 */
export async function acceptEditProposal(input: { user: EditUser; proposalId: string }): Promise<EditAcceptResult> {
  const { user, proposalId } = input;

  // 1. Claim.
  const [claimed]: EditProposalRow[] = await db
    .update(editProposals)
    .set({ status: "accepting", claimedAt: sql`now()` })
    .where(
      and(
        eq(editProposals.id, proposalId),
        eq(editProposals.userId, user.id),
        or(
          eq(editProposals.status, "open"),
          and(
            eq(editProposals.status, "accepting"),
            lt(editProposals.claimedAt, sql`now() - make_interval(mins => ${CLAIM_TIMEOUT_MINUTES})`),
          ),
        ),
        gt(editProposals.expiresAt, sql`now()`),
      ),
    )
    .returning();
  if (claimed === undefined) {
    return explainFailedClaim(proposalId, user.id);
  }
  const proposal: EditProposalRow = claimed;

  let generationId: string | undefined;
  let charged = false;
  const apiModelId = getRunnableModel(proposal.model)?.apiModelId ?? proposal.model;
  const usage: EditTokenUsage = { inputTokens: proposal.inputTokens, outputTokens: proposal.outputTokens };

  try {
    // 2. Project gates.
    const [project] = await db
      .select({ status: projects.status })
      .from(projects)
      .where(and(eq(projects.id, proposal.projectId), eq(projects.userId, user.id)));
    if (project === undefined) {
      await releaseClaim(proposal.id, "open");
      throw new HttpError(404, "project_not_found", "Project not found.");
    }
    if (project.status !== "active") {
      await releaseClaim(proposal.id, "open");
      throw new HttpError(409, "project_archived", "This project is archived. Restore it to edit it.");
    }
    const currentRevision = await readCurrentRevision(proposal.projectId, user.id);
    if (currentRevision !== proposal.baseRevision) {
      await releaseClaim(proposal.id, "stale");
      return { conflict: true, currentRevision, body: null };
    }

    // 3. Balance.
    await failStalePendingRuns(user.id);
    const balance = await getTokenBalance(user.id);
    if (balance < proposal.credits) {
      await releaseClaim(proposal.id, "open");
      throw new HttpError(
        403,
        "plan_limit_reached",
        `You don't have enough credits for this change. You have ${balance} left and it needs ${proposal.credits}.`,
      );
    }

    // 4. History row, charge, save.
    const [row] = await db
      .insert(generationHistory)
      .values({
        userId: user.id,
        projectId: proposal.projectId,
        templateId: null,
        tierAtGeneration: user.tier,
        prompt: proposal.instruction,
        model: proposal.model,
        status: "pending",
        runCost: clampRunCost(proposal.credits),
      })
      .returning({ id: generationHistory.id });
    if (row === undefined) {
      await releaseClaim(proposal.id, "open");
      throw new HttpError(500, "internal_error", "Could not start saving the change.");
    }
    const newGenerationId: string = row.id;
    generationId = newGenerationId;

    await consumeTokens(user.id, newGenerationId, proposal.credits);
    charged = true;

    const editSummary = summaryOrNull(proposal.summary);
    const saved: boolean = await db.transaction(async (tx: any) => {
      const updated = await tx
        .update(projects)
        .set({ latestBlueprint: proposal.blueprint })
        .where(
          and(
            eq(projects.id, proposal.projectId),
            eq(projects.userId, user.id),
            eq(projects.status, "active"),
            sql`coalesce((${projects.latestBlueprint} ->> 'revision')::int, 1) = ${proposal.baseRevision}`,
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
          blueprint: proposal.blueprint,
          editSummary,
          inputTokens: proposal.inputTokens,
          outputTokens: proposal.outputTokens,
          costMicroUsd: proposal.costMicroUsd,
          runCost: clampRunCost(proposal.credits),
          completedAt: new Date(),
        })
        .where(eq(generationHistory.id, newGenerationId));
      await tx
        .update(editProposals)
        .set({ status: "accepted", generationId: newGenerationId, decidedAt: sql`now()`, claimedAt: null })
        .where(and(eq(editProposals.id, proposal.id), eq(editProposals.status, "accepting")));
      return true;
    });

    if (!saved) {
      // Another tab saved while this Accept was running. Give the credits back.
      await safeRefund(newGenerationId);
      charged = false;
      await markFailed(
        newGenerationId,
        apiModelId,
        "Blueprint changed while the change was being saved.",
        "revision_conflict_during_accept",
        usage,
      );
      await releaseClaim(proposal.id, "stale");
      return { conflict: true, currentRevision: await readCurrentRevision(proposal.projectId, user.id), body: null };
    }

    return {
      conflict: false,
      currentRevision: proposal.revision,
      body: {
        success: true,
        replayed: false,
        generationId: newGenerationId,
        projectId: proposal.projectId,
        kind: proposal.kind,
        revision: proposal.revision,
        summary: proposal.summary,
        creditsCharged: proposal.credits,
        blueprint: proposal.blueprint,
      },
    };
  } catch (error) {
    if (error instanceof HttpError && generationId === undefined) {
      // Already handled above (the claim was released before throwing).
      throw error;
    }
    if (charged && generationId !== undefined) {
      await safeRefund(generationId);
    }
    const failure =
      error instanceof InsufficientTokensError
        ? new HttpError(403, "plan_limit_reached", `You don't have enough credits for this change. You have ${error.available} left.`)
        : error;
    if (generationId !== undefined) {
      const message = failure instanceof HttpError ? failure.message : "The change couldn't be saved.";
      await markFailed(generationId, apiModelId, message, failureDetail(failure), usage);
    }
    await releaseClaim(proposal.id, "open");
    throw failure;
  }
}

/* ------------------------------------------------------------------------ */
/* Reject                                                                    */
/* ------------------------------------------------------------------------ */

export interface EditRejectBody {
  readonly success: true;
  readonly status: "rejected" | "stale" | "expired";
}

/** Closes an open preview. Safe to repeat. A preview that is already accepted cannot be rejected. */
export async function rejectEditProposal(input: { userId: string; proposalId: string }): Promise<EditRejectBody> {
  const { userId, proposalId } = input;
  const updated: Array<{ id: string }> = await db
    .update(editProposals)
    .set({ status: "rejected", decidedAt: sql`now()` })
    .where(and(eq(editProposals.id, proposalId), eq(editProposals.userId, userId), eq(editProposals.status, "open")))
    .returning({ id: editProposals.id });
  if (updated.length > 0) {
    return { success: true, status: "rejected" };
  }
  const [row] = await db
    .select({ status: editProposals.status })
    .from(editProposals)
    .where(and(eq(editProposals.id, proposalId), eq(editProposals.userId, userId)));
  if (row === undefined) {
    throw new HttpError(404, "proposal_not_found", "This preview was not found.");
  }
  switch (row.status) {
    case "rejected":
    case "stale":
    case "expired":
      return { success: true, status: row.status };
    case "accepted":
      throw new HttpError(409, "proposal_already_accepted", "This change was already saved.");
    default:
      throw new HttpError(409, "proposal_in_progress", "This change is being saved right now.");
  }
}
