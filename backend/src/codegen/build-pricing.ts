/**
 * Pricing and cost reading for Mode A (phase 19, first part). Pure: no database, no network, no clock.
 *
 * The rule is the one the rest of Synkrave already uses (lib/edit-pricing.ts): the customer pays the
 * provider cost times a margin (today 2), turned into whole credits and rounded UP, with a floor of one
 * credit for any run that cost anything. The margin and the price of a credit are PASSED IN, so there is one
 * source for them and they cannot drift: the routes take them from lib/edit-pricing.ts and config/plans.ts.
 *
 * The cost of a build or a fix is the figure saved with it (codegen/job-cost.ts), which is a deliberate UPPER
 * BOUND: cache reads are priced as full input. So the credits worked out here never undercharge, and the
 * cost view shows the tokens next to it so the real provider invoice can be compared with it.
 *
 * NOTHING HERE CHARGES ANYONE. See the phase report: charging waits for the measurement run and for the
 * owner's decisions (free tier, Starter plan, whether tester accounts pay).
 */

export interface CreditPricing {
  /** Customer price as a multiple of provider cost. */
  margin: number;
  /** USD value of one credit. */
  usdPerCredit: number;
}

const CEIL_EPSILON = 1e-9;

/** Whole credits for a cost in micro dollars. 0 only when the cost is 0. */
export function creditsForMicroUsd(microUsd: number, pricing: CreditPricing): number {
  if (!Number.isFinite(microUsd) || microUsd <= 0) return 0;
  if (!(pricing.margin > 0) || !(pricing.usdPerCredit > 0)) throw new Error("creditsForMicroUsd: pricing must be positive");
  return Math.max(1, Math.ceil(((microUsd / 1_000_000) * pricing.margin) / pricing.usdPerCredit - CEIL_EPSILON));
}

export const usd = (micro: number): number => Math.round((micro / 1_000_000) * 10_000) / 10_000;

export interface CostRow {
  id: string;
  target: string;
  status: string;
  model: string;
  createdAt: Date | string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costMicroUsd: number;
  /** Model calls spent on repairs. */
  repairs: number;
  /** Chat fixes of this build, every paid attempt included. */
  fixes: { count: number; accepted: number; failed: number; costMicroUsd: number };
}

export interface TargetSummary {
  jobs: number;
  completed: number;
  failed: number;
  avgCostUsd: number;
  p50CostUsd: number;
  p90CostUsd: number;
  maxCostUsd: number;
  avgCreditsAtMargin: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  avgRepairs: number;
  fixes: { count: number; avgCostUsd: number };
}

export interface CostSummary {
  jobsConsidered: number;
  byTarget: Record<string, TargetSummary>;
  totals: { buildCostUsd: number; fixCostUsd: number };
  jobs: Array<{
    id: string;
    target: string;
    status: string;
    model: string;
    createdAt: Date | string;
    costUsd: number;
    creditsAtMargin: number;
    tokens: { input: number; output: number; cacheWrite: number; cacheRead: number };
    repairs: number;
    fixes: { count: number; accepted: number; failed: number; costUsd: number };
  }>;
}

/** Nearest-rank percentile of an ascending list. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(sorted.length, rank) - 1] as number;
}

const mean = (values: readonly number[]): number => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Reads a list of finished builds into the numbers the owner needs to price from. Rows that are not finished are ignored. */
export function summarizeBuildCosts(rows: readonly CostRow[], pricing: CreditPricing): CostSummary {
  const finished = rows.filter((r) => r.status === "completed" || r.status === "failed");
  const groups = new Map<string, CostRow[]>();
  for (const row of finished) groups.set(row.target, [...(groups.get(row.target) ?? []), row]);

  const byTarget: Record<string, TargetSummary> = {};
  for (const [target, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const costs = list.map((r) => r.costMicroUsd).sort((a, b) => a - b);
    const fixCount = list.reduce((s, r) => s + r.fixes.count, 0);
    const fixCost = list.reduce((s, r) => s + r.fixes.costMicroUsd, 0);
    byTarget[target] = {
      jobs: list.length,
      completed: list.filter((r) => r.status === "completed").length,
      failed: list.filter((r) => r.status === "failed").length,
      avgCostUsd: usd(mean(costs)),
      p50CostUsd: usd(percentile(costs, 50)),
      p90CostUsd: usd(percentile(costs, 90)),
      maxCostUsd: usd(costs.at(-1) ?? 0),
      avgCreditsAtMargin: round1(mean(list.map((r) => creditsForMicroUsd(r.costMicroUsd, pricing)))),
      avgInputTokens: Math.round(mean(list.map((r) => r.inputTokens + r.cacheWriteTokens + r.cacheReadTokens))),
      avgOutputTokens: Math.round(mean(list.map((r) => r.outputTokens))),
      avgRepairs: round1(mean(list.map((r) => r.repairs))),
      fixes: { count: fixCount, avgCostUsd: fixCount === 0 ? 0 : usd(fixCost / fixCount) },
    };
  }

  return {
    jobsConsidered: finished.length,
    byTarget,
    totals: {
      buildCostUsd: round4(usd(finished.reduce((s, r) => s + r.costMicroUsd, 0))),
      fixCostUsd: round4(usd(finished.reduce((s, r) => s + r.fixes.costMicroUsd, 0))),
    },
    jobs: finished.map((r) => ({
      id: r.id,
      target: r.target,
      status: r.status,
      model: r.model,
      createdAt: r.createdAt,
      costUsd: usd(r.costMicroUsd),
      creditsAtMargin: creditsForMicroUsd(r.costMicroUsd, pricing),
      tokens: { input: r.inputTokens, output: r.outputTokens, cacheWrite: r.cacheWriteTokens, cacheRead: r.cacheReadTokens },
      repairs: r.repairs,
      fixes: { count: r.fixes.count, accepted: r.fixes.accepted, failed: r.fixes.failed, costUsd: usd(r.fixes.costMicroUsd) },
    })),
  };
}
