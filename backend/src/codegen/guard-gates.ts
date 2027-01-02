import type { RequestHandler, Request } from "express";
import { HttpError } from "../lib/http";
import { reportModeA } from "../lib/mode-a-alerts";
import { getAuth } from "../middleware/auth";
import { buildLimiter } from "../middleware/rateLimit";
import { dailyTotalCapMicroUsd, dailyUserCapMicroUsd, dailyVerdict, isModeAPaused } from "./guard";
import { spentLast24h } from "./spend-store";

/**
 * The Express side of guard.ts (phase 21, part 1). Mount these on routes that start a paid model call
 * (new spec, new build, new fix), AFTER the Mode A gate (so requireAuth has run), in this order:
 *   pauseGate -> the Mode A burst limiter -> the shared generateLimiter -> dailySpendGate
 *
 * Burst limits, per signed-in user, with their own counters (Mode B's generateLimiter is shared with
 * /api/generate). Like every in-memory limiter they count per server instance (see middleware/rateLimit.ts),
 * so the daily spend cap, which reads the database, is the real cap. Tunable without a code change:
 *   MODE_A_SPEC_LIMIT   new specs per hour, default 20
 *   MODE_A_START_LIMIT  new builds per hour, default 6
 *   MODE_A_FIX_LIMIT    new fixes per hour, default 30
 * Defaults are guesses. RATE_LIMIT_DISABLED=true switches these off too.
 */

const HOUR_MS = 60 * 60 * 1000;

function intFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const userKey: Parameters<typeof buildLimiter>[0]["key"] = (req) => req.auth?.user.id ?? req.ip ?? "unknown";

export const buildSpecLimiter = buildLimiter({
  name: "mode-a-spec",
  windowMs: HOUR_MS,
  limit: () => intFromEnv("MODE_A_SPEC_LIMIT", 20),
  key: userKey,
});
export const buildStartLimiter = buildLimiter({
  name: "mode-a-start",
  windowMs: HOUR_MS,
  limit: () => intFromEnv("MODE_A_START_LIMIT", 6),
  key: userKey,
});
export const buildFixLimiter = buildLimiter({
  name: "mode-a-fix",
  windowMs: HOUR_MS,
  limit: () => intFromEnv("MODE_A_FIX_LIMIT", 30),
  key: userKey,
});

export const PAUSED_MESSAGE = "Building is paused for a short while. Your projects are safe. Try again later.";

export const pauseGate: RequestHandler = (_req, _res, next) => {
  if (isModeAPaused()) {
    next(new HttpError(503, "mode_a_paused", PAUSED_MESSAGE));
  } else {
    next();
  }
};

/**
 * Refuses a new paid run when it could take today's spend past a cap. nextWorstCase is the most the run
 * may spend (the job or fix cap), read at request time so an environment change applies.
 * If the database cannot be read the run is refused (fails closed): no check means no spending.
 */
export function dailySpendGate(nextWorstCase: (req: Request) => number | Promise<number>): RequestHandler {
  return (req, _res, next) => {
    const { user } = getAuth(req);
    Promise.all([spentLast24h(user.id), nextWorstCase(req)])
      .then(([spent, worstCase]) => {
        const verdict = dailyVerdict({
          userSpent: spent.userMicroUsd,
          totalSpent: spent.totalMicroUsd,
          nextWorstCase: worstCase,
          userCap: dailyUserCapMicroUsd(),
          totalCap: dailyTotalCapMicroUsd(),
        });
        if (verdict === "user_cap") {
          next(new HttpError(429, "daily_limit", "You've reached today's building limit. Try again tomorrow."));
        } else if (verdict === "total_cap") {
          // The owner wants to know at once when everyone is blocked (log line plus Sentry, phase 21 part 2).
          void reportModeA("daily_total_cap", { spent_micro_usd: spent.totalMicroUsd }, "error").finally(() =>
            next(new HttpError(503, "busy_today", "Synkrave has reached its building limit for today. Try again tomorrow.")),
          );
        } else {
          next();
        }
      })
      .catch((error: unknown) => {
        console.error("[mode-a] could not read today's spend", error);
        void reportModeA("spend_check_unavailable", {}, "error").finally(() =>
          next(new HttpError(503, "spend_check_unavailable", "Couldn't start right now. Try again in a moment.")),
        );
      });
  };
}
