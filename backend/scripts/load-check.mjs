// Load and failure check (phase 21, part 2). FREE: it never calls a model and never signs in.
// Plain Node 22, no packages. Run by the workflow .github/workflows/load-check.yml, or by hand:
//   node backend/scripts/load-check.mjs https://www.synkrave.com
//
// What it checks:
//   A. GET /api/health under load (the function boots and answers)
//   B. GET /api/health/ready under lighter load (the database answers)
//   C. Mode A stays hidden from people who are not signed in (never 200, never a server error)
//   D. Sign-in rate limiting: 12 wrong sign-ins for one made-up address should meet a 429
// Every threshold here is a GUESS, not a measured target. Change them below when real numbers exist.

import { pathToFileURL } from "node:url";

export const THRESHOLDS = {
  maxErrorRate: 0.01, // server errors (5xx) and network failures, as a share of all requests
  healthP95Ms: 1500,
  readyP95Ms: 3000,
  limitedShareInconclusive: 0.5, // if more than half are 429 (a firewall), the load result says nothing
};

export function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

/** results: [{ status, ms }] where status 0 means the request failed on the network. */
export function summarize(results) {
  const total = results.length;
  const errors = results.filter((r) => r.status === 0 || r.status >= 500).length;
  const limited = results.filter((r) => r.status === 429).length;
  const ok = results.filter((r) => r.status >= 200 && r.status < 300).length;
  const ms = results.filter((r) => r.status !== 0).map((r) => r.ms);
  return {
    total,
    ok,
    errors,
    limited,
    errorRate: total === 0 ? 0 : errors / total,
    limitedShare: total === 0 ? 0 : limited / total,
    p50: percentile(ms, 50),
    p95: percentile(ms, 95),
    max: ms.length === 0 ? 0 : Math.max(...ms),
  };
}

/** "pass", "fail" or "inconclusive" for one load section. */
export function loadVerdict(summary, p95LimitMs, t = THRESHOLDS) {
  if (summary.total === 0) return "inconclusive";
  if (summary.errorRate > t.maxErrorRate) return "fail";
  if (summary.limitedShare > t.limitedShareInconclusive) return "inconclusive";
  return summary.p95 <= p95LimitMs ? "pass" : "fail";
}

/** Mode A must look absent to a stranger: 401 or 404 only. */
export function hiddenVerdict(statuses) {
  if (statuses.length === 0) return "inconclusive";
  return statuses.every((s) => s === 401 || s === 404) ? "pass" : "fail";
}

/**
 * The sign-in limiter counts per server instance (see middleware/rateLimit.ts), so on Vercel the requests
 * can land on several instances and never meet a 429. That is a warning, not a failure. A server error is.
 */
export function rateLimitVerdict(statuses) {
  if (statuses.some((s) => s === 0 || s >= 500)) return "fail";
  return statuses.includes(429) ? "pass" : "warning";
}

/** A whole number inside [min, max], or the fallback, so a typo can never flood the site. */
export function boundedInt(raw, fallback, min, max) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min ? Math.min(n, max) : fallback;
}

async function timed(url, init) {
  const started = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    await res.arrayBuffer().catch(() => undefined);
    return { status: res.status, ms: Math.round(performance.now() - started) };
  } catch {
    return { status: 0, ms: Math.round(performance.now() - started) };
  }
}

async function burst(url, count, concurrency) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < count) {
      next += 1;
      results.push(await timed(url, { headers: { "user-agent": "synkrave-load-check" } }));
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

function line(name, verdict, detail) {
  const mark = verdict === "pass" ? "PASS" : verdict === "fail" ? "FAIL" : verdict === "warning" ? "WARN" : "????";
  console.log(`${mark}  ${name.padEnd(28)} ${detail}`);
}

const describeSummary = (s) =>
  `${s.total} requests, ${s.ok} ok, ${s.errors} errors, ${s.limited} limited (429), p50 ${s.p50} ms, p95 ${s.p95} ms, max ${s.max} ms`;

export async function main(baseArg, options = {}) {
  const base = String(baseArg ?? "").trim().replace(/\/+$/, "");
  // https only, except a server on this same machine (used by the tests).
  if (!/^(?:https:\/\/[^/]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)$/.test(base)) {
    console.log("Give the site address, for example: https://www.synkrave.com");
    return 2;
  }
  const healthCount = boundedInt(options.healthCount, 300, 1, 2000);
  const concurrency = boundedInt(options.concurrency, 20, 1, 50);
  console.log(`Load check of ${base} (free: no model calls, no sign in). Thresholds are guesses.\n`);
  const verdicts = [];

  const health = summarize(await burst(`${base}/api/health`, healthCount, concurrency));
  verdicts.push(loadVerdict(health, THRESHOLDS.healthP95Ms));
  line("A. health under load", verdicts.at(-1), describeSummary(health));

  const ready = summarize(await burst(`${base}/api/health/ready`, Math.ceil(healthCount / 3), Math.ceil(concurrency / 2)));
  verdicts.push(loadVerdict(ready, THRESHOLDS.readyP95Ms));
  line("B. database under load", verdicts.at(-1), describeSummary(ready));

  const hidden = [];
  for (let i = 0; i < 5; i += 1) hidden.push((await timed(`${base}/api/build/pricing`, {})).status);
  verdicts.push(hiddenVerdict(hidden));
  line("C. Mode A hidden", verdicts.at(-1), `answers: ${hidden.join(", ")} (401 or 404 expected)`);

  const email = `load-check-${Date.now()}@example.invalid`;
  const signIns = [];
  for (let i = 0; i < 12; i += 1) {
    const r = await timed(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "synkrave-load-check" },
      body: JSON.stringify({ email, password: "not-a-real-password-1" }),
    });
    signIns.push(r.status);
  }
  verdicts.push(rateLimitVerdict(signIns));
  line("D. sign-in rate limit", verdicts.at(-1), `answers: ${signIns.join(", ")} (a 429 expected near the end)`);

  const failed = verdicts.includes("fail");
  console.log(`\nResult: ${failed ? "FAILED" : verdicts.every((v) => v === "pass") ? "all passed" : "passed with warnings or unclear parts"}`);
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2], { healthCount: process.env.LOAD_COUNT, concurrency: process.env.LOAD_CONCURRENCY }).then((code) => {
    process.exitCode = code;
  });
}
