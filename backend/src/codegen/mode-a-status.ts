import { isChargingEnabled } from "./charging-flag";
import { EVERYONE, isModeAAllowedFor, isModeAEnabled, parseAllowlist } from "./flags";
import { dailyTotalCapMicroUsd, dailyUserCapMicroUsd, isModeAPaused } from "./guard";
import { DEFAULT_JOB_COST_CAP_USD, jobCostCapMicroUsd } from "./limits";

/**
 * The answer of GET /admin/mode-a-status, built from plain values (pure: no database, no network).
 * Yes/no answers and counts only: never a key, an email list or any secret. See routes/adminModeA.ts.
 */

export const MODE_A_TABLES = ["build_specs", "build_jobs", "build_edits", "build_charges"] as const;

export interface ModeAStatusInput {
  env: NodeJS.ProcessEnv;
  user: { id: string; email: string };
  /** Which of MODE_A_TABLES exist in the database this server is connected to. */
  tablesPresent: readonly string[];
}

/** The answer, built from plain values so a test can check every case without a database. */
export function buildModeAStatus({ env, user, tablesPresent }: ModeAStatusInput) {
  const allowlist = parseAllowlist(env.MODE_A_ALLOWLIST);
  const enabled = isModeAEnabled(env);
  const allowedForYou = isModeAAllowedFor(user, env);
  const missingTables = MODE_A_TABLES.filter((name) => !tablesPresent.includes(name));
  const problems: string[] = [];
  if (!enabled) problems.push("MODE_A_ENABLED is not on for this deployment.");
  if (enabled && !allowedForYou)
    problems.push("You are not on MODE_A_ALLOWLIST (add your email or user id), or * is set while MODE_A_CHARGING is off.");
  if (missingTables.length > 0)
    problems.push(`These tables are missing in the database: ${missingTables.join(", ")}. Run the SQL files from backend/manual-sql.`);
  if (!env.ANTHROPIC_API_KEY?.trim()) problems.push("ANTHROPIC_API_KEY is not set, so builds cannot run.");
  return {
    success: true as const,
    deployment: {
      environment: env.VERCEL_ENV ?? null,
      commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    },
    flags: {
      enabled,
      paused: isModeAPaused(env),
      charging: isChargingEnabled(env),
      allowlistEntries: allowlist.ids.size + allowlist.emails.size,
      everyone: allowlist.ids.has(EVERYONE),
    },
    you: { allowed: allowedForYou },
    tables: Object.fromEntries(MODE_A_TABLES.map((name) => [name, tablesPresent.includes(name)])),
    anthropicKeySet: Boolean(env.ANTHROPIC_API_KEY?.trim()),
    limits: {
      jobCostCapUsd: jobCostCapMicroUsd(env) / 1_000_000,
      defaultJobCostCapUsd: DEFAULT_JOB_COST_CAP_USD,
      dailyUserCapUsd: dailyUserCapMicroUsd(env) / 1_000_000,
      dailyTotalCapUsd: dailyTotalCapMicroUsd(env) / 1_000_000,
    },
    ready: problems.length === 0,
    problems,
  };
}
