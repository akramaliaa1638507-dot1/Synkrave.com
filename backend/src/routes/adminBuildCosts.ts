import { and, desc, gt, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { summarizeBuildCosts, type CostRow } from "../codegen/build-pricing";
import { buildEdits } from "../db/schema/build-edits";
import { buildJobs } from "../db/schema/build-jobs";
import { db } from "../db";
import { PROFIT_MARGIN_MULTIPLIER, getUsdPerCredit } from "../lib/edit-pricing";
import { asyncHandler, parseBody } from "../lib/http";

/**
 * Admin: what Mode A builds and chat fixes really cost. Mounted behind requireRole("admin") in
 * src/routes/index.ts (the "/admin" prefix is protected there, so this file adds no auth of its own).
 *
 *   GET /admin/build-costs?days=30   (1 to 90, default 30)
 *
 * Finished builds of the last N days (newest 500), with their tokens, cost, repairs and the cost of the chat
 * fixes made on them, and a summary per target: average, median (p50), p90 and maximum cost, and the credits
 * the 2x rule would charge. This is the tool for the real-cost measurement the phase 19 pricing waits for:
 * run real builds with the flag on, then read this.
 *
 * The cost is the saved UPPER BOUND (cache reads priced as full input, codegen/job-cost.ts), so it is never
 * lower than the provider invoice; compare the tokens with the invoice for the true figure. Credits use the
 * cheapest paid credit price (lib/edit-pricing.ts getUsdPerCredit), the safe choice. Nobody is charged yet.
 * Read-only. Includes every account, tester accounts too.
 */

const querySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });
const MAX_JOBS = 500;

const router = Router();

router.get(
  "/build-costs",
  asyncHandler(async (req, res) => {
    const { days } = parseBody(querySchema, req.query);
    const jobs = await db
      .select()
      .from(buildJobs)
      .where(and(gt(buildJobs.createdAt, sql`now() - make_interval(days => ${days})`), inArray(buildJobs.status, ["completed", "failed"])))
      .orderBy(desc(buildJobs.createdAt))
      .limit(MAX_JOBS);

    const ids: string[] = jobs.map((j: { id: string }) => j.id);
    const edits: Array<{ jobId: string; count: number; accepted: number; failed: number; costMicroUsd: number }> =
      ids.length === 0
        ? []
        : await db
            .select({
              jobId: buildEdits.jobId,
              count: sql<number>`count(*)::int`,
              accepted: sql<number>`(count(*) filter (where ${buildEdits.status} in ('accepted', 'undone')))::int`,
              failed: sql<number>`(count(*) filter (where ${buildEdits.status} = 'failed'))::int`,
              costMicroUsd: sql<number>`coalesce(sum(${buildEdits.costMicroUsd}), 0)::float8`,
            })
            .from(buildEdits)
            .where(inArray(buildEdits.jobId, ids))
            .groupBy(buildEdits.jobId);
    const editsByJob = new Map(edits.map((e) => [e.jobId, e]));

    const rows: CostRow[] = jobs.map((j: typeof buildJobs.$inferSelect) => {
      const e = editsByJob.get(j.id);
      return {
        id: j.id,
        target: j.target,
        status: j.status,
        model: j.model,
        createdAt: j.createdAt,
        inputTokens: j.inputTokens,
        outputTokens: j.outputTokens,
        cacheWriteTokens: j.cacheWriteTokens,
        cacheReadTokens: j.cacheReadTokens,
        costMicroUsd: Number(j.costMicroUsd),
        repairs: j.fixAttempts,
        fixes: {
          count: Number(e?.count ?? 0),
          accepted: Number(e?.accepted ?? 0),
          failed: Number(e?.failed ?? 0),
          costMicroUsd: Number(e?.costMicroUsd ?? 0),
        },
      };
    });

    const pricing = { margin: PROFIT_MARGIN_MULTIPLIER, usdPerCredit: getUsdPerCredit() };
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      success: true,
      days,
      limitedTo: MAX_JOBS,
      pricing: {
        ...pricing,
        note: "Credits use the cheapest paid credit price. Costs are an upper bound (cache reads at full input price).",
      },
      ...summarizeBuildCosts(rows, pricing),
    });
  }),
);

export default router;
