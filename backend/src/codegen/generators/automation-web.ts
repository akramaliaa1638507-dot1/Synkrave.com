/**
 * The route templates and the status page of a generated automation project (phase 16). Written by
 * Synkrave, never by the model. A route file has only two spec values in it, the trigger id and type,
 * put in with JSON.stringify (see automation-scaffold.ts). String.raw, no backticks or dollar braces.
 *
 * Webhook and event triggers: POST, protected by the secret in WEBHOOK_SECRET (header x-webhook-secret).
 * Schedule triggers: GET, protected by CRON_SECRET (Vercel sends it as a bearer token when that
 * environment variable is set). With no secret set the route refuses to run, it never runs open.
 */

export const WEBHOOK_ROUTE_TEMPLATE = String.raw`import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runWorkflow } from "@/lib/workflow";

export const runtime = "nodejs";
export const maxDuration = 60;

const TRIGGER = __TRIGGER__;
const MAX_BODY_CHARS = 100000;
// A caller that sends an Idempotency-Key header is run once per key. Kept in one server's memory (best effort).
const seen = new Map<string, number>();

function alreadyRun(key: string | null): boolean {
  if (key === null || key === "") return false;
  const now = Date.now();
  for (const [old, at] of seen) if (now - at > 600000) seen.delete(old);
  if (seen.has(key)) return true;
  seen.set(key, now);
  return false;
}

function sameSecret(given: string | null, expected: string): boolean {
  if (given === null) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** POST with the header x-webhook-secret. Add ?dryRun=1 to run without sending anything. */
export async function POST(request: Request) {
  const secret = process.env.WEBHOOK_SECRET ?? "";
  if (secret === "") {
    return NextResponse.json({ error: "This automation is not set up yet: WEBHOOK_SECRET is missing." }, { status: 500 });
  }
  if (!sameSecret(request.headers.get("x-webhook-secret"), secret)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) {
    return NextResponse.json({ error: "The request is too large." }, { status: 413 });
  }
  let payload: unknown = null;
  if (raw !== "") {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = raw;
    }
  }
  const forceDryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  if (!forceDryRun && alreadyRun(request.headers.get("idempotency-key"))) {
    return NextResponse.json({ duplicate: true }, { status: 200 });
  }
  const report = await runWorkflow(TRIGGER, payload, forceDryRun);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
}
`;

export const CRON_ROUTE_TEMPLATE = String.raw`import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runWorkflow } from "@/lib/workflow";

export const runtime = "nodejs";
export const maxDuration = 60;

const TRIGGER = __TRIGGER__;
let lastRunAt = 0;

function sameSecret(given: string | null, expected: string): boolean {
  if (given === null) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called on a schedule by Vercel Cron (see vercel.json). Add ?dryRun=1 to run without sending anything. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret === "") {
    return NextResponse.json({ error: "This automation is not set up yet: CRON_SECRET is missing." }, { status: 500 });
  }
  if (!sameSecret(request.headers.get("authorization"), "Bearer " + secret)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const forceDryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  // A schedule can be delivered twice; a second call within 50 seconds is ignored.
  if (!forceDryRun && Date.now() - lastRunAt < 50000) return NextResponse.json({ duplicate: true }, { status: 200 });
  if (!forceDryRun) lastRunAt = Date.now();
  const report = await runWorkflow(TRIGGER, null, forceDryRun);
  return NextResponse.json(report, { status: report.ok ? 200 : 500 });
}
`;

export const AUTOMATION_PAGE_FILE = String.raw`import { automationName, automationSummary, steps, triggers } from "@/lib/automation-config";
import { isLive } from "@/lib/connectors";

export const dynamic = "force-dynamic";

export default function Page() {
  const live = isLive();
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <h1>{automationName}</h1>
      <p>{automationSummary}</p>
      <p>
        Mode: <strong>{live ? "LIVE (messages and requests really go out)" : "DRY RUN (nothing goes out)"}</strong>
      </p>
      <h2>Triggers</h2>
      <ul>
        {triggers.map((trigger) => (
          <li key={trigger.id}>
            {trigger.description} ({trigger.type}, {trigger.path})
          </li>
        ))}
      </ul>
      <h2>Steps</h2>
      <ol>
        {steps.map((step) => (
          <li key={step.id}>
            {step.title}: {step.action}
          </li>
        ))}
      </ol>
    </main>
  );
}
`;
