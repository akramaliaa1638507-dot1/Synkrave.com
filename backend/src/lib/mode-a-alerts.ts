import * as Sentry from "@sentry/node";
import { isSentryEnabled } from "./instrument";

/**
 * Alerts for Mode A (phase 21, part 2). Before this, Sentry only saw route errors with status 500, so a
 * build that failed inside Inngest, a stuck build or a reached spending cap never reached it.
 *
 * Each alert writes ONE log line starting with "[mode-a-alert]" (visible in Vercel logs even without
 * Sentry) and, when SENTRY_DSN is set, one Sentry event:
 *   - message "Mode A: <alert>", tag mode_a_alert=<alert>, plus the tags given (ids, codes, counts only)
 *   - grouped by alert and code (fingerprint), so the owner can set one alert rule per kind in Sentry
 * Never a prompt, a file, an email or a token: only the short values passed as tags.
 * Never throws, so an alert can never break a build or a response.
 */

export const MODE_A_ALERTS = ["build_failed", "build_stuck", "daily_total_cap", "spend_check_unavailable"] as const;
export type ModeAAlert = (typeof MODE_A_ALERTS)[number];
export type AlertLevel = "warning" | "error";
export type AlertTags = Readonly<Record<string, string | number>>;

/** Tag values are cut to 100 characters, so nothing long (or private) can ride along by mistake. */
export function cleanTags(tags: AlertTags): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tags)) {
    if (!/^[a-z0-9_]{1,32}$/.test(key)) continue;
    out[key] = String(value).slice(0, 100);
  }
  return out;
}

export async function reportModeA(alert: ModeAAlert, tags: AlertTags = {}, level: AlertLevel = "warning"): Promise<void> {
  const clean = cleanTags(tags);
  try {
    const line = `[mode-a-alert] ${alert} ${JSON.stringify(clean)}`;
    if (level === "error") console.error(line);
    else console.warn(line);
    if (!isSentryEnabled()) return;
    Sentry.withScope((scope) => {
      scope.setLevel(level);
      scope.setTag("mode_a_alert", alert);
      for (const [key, value] of Object.entries(clean)) scope.setTag(key, value);
      scope.setFingerprint(["mode-a", alert, clean.code ?? ""]);
      Sentry.captureMessage(`Mode A: ${alert}`);
    });
    await Sentry.flush(2000);
  } catch {
    // Alerts must never break a build or a response.
  }
}

/** A failed build is a warning when the model's files failed the checks, an error for everything else. */
export function levelForBuildFailure(code: string): AlertLevel {
  return code === "validation_failed" ? "warning" : "error";
}
