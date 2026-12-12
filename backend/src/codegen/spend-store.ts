import { gte, sql } from "drizzle-orm";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../config/models";
import { db } from "../db";
import { buildEdits } from "../db/schema/build-edits";
import { buildJobs } from "../db/schema/build-jobs";
import { buildSpecs } from "../db/schema/build-specs";
import { costMicroUsd, ZERO_USAGE } from "./job-cost";

/**
 * What Mode A spent in the last 24 hours, for one person and for everyone (phase 21, part 1).
 * Counts builds (build_jobs), fixes (build_edits, failed attempts too) and specs (build_specs, which keep
 * tokens only, so their cost is worked out here from config/models.ts). All figures are upper bounds in
 * micro dollars, like job-cost.ts. Read by the daily cap check in guard-gates.ts.
 *
 * Note on speed: the everyone total reads the last day's rows of three tables. The existing indexes start
 * with user_id, so at large scale this wants an index on created_at alone. Fine at today's volume.
 */

export const SPEND_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface SpentLast24h {
  userMicroUsd: number;
  totalMicroUsd: number;
}

const num = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export async function spentLast24h(userId: string, now: Date = new Date()): Promise<SpentLast24h> {
  const since = new Date(now.getTime() - SPEND_WINDOW_MS);

  const sums = async (table: typeof buildJobs | typeof buildEdits) => {
    const [row] = await db
      .select({
        user: sql<string>`coalesce(sum(case when ${table.userId} = ${userId} then ${table.costMicroUsd} else 0 end), 0)`,
        total: sql<string>`coalesce(sum(${table.costMicroUsd}), 0)`,
      })
      .from(table)
      .where(gte(table.createdAt, since));
    return { user: num(row?.user), total: num(row?.total) };
  };

  const jobs = await sums(buildJobs);
  const edits = await sums(buildEdits);

  const specRows = await db
    .select({
      model: buildSpecs.model,
      userIn: sql<string>`coalesce(sum(case when ${buildSpecs.userId} = ${userId} then ${buildSpecs.inputTokens} else 0 end), 0)`,
      userOut: sql<string>`coalesce(sum(case when ${buildSpecs.userId} = ${userId} then ${buildSpecs.outputTokens} else 0 end), 0)`,
      totalIn: sql<string>`coalesce(sum(${buildSpecs.inputTokens}), 0)`,
      totalOut: sql<string>`coalesce(sum(${buildSpecs.outputTokens}), 0)`,
    })
    .from(buildSpecs)
    .where(gte(buildSpecs.createdAt, since))
    .groupBy(buildSpecs.model);

  let specUser = 0;
  let specTotal = 0;
  for (const row of specRows) {
    // A model no longer in the list is counted at the default model's rates, so it is never counted as free.
    const rates = (getRunnableModel(row.model) ?? getRunnableModel(DEFAULT_MODEL_ID))?.rates;
    if (rates === undefined) continue;
    specUser += costMicroUsd(rates, { ...ZERO_USAGE, inputTokens: num(row.userIn), outputTokens: num(row.userOut) });
    specTotal += costMicroUsd(rates, { ...ZERO_USAGE, inputTokens: num(row.totalIn), outputTokens: num(row.totalOut) });
  }

  return { userMicroUsd: jobs.user + edits.user + specUser, totalMicroUsd: jobs.total + edits.total + specTotal };
}
