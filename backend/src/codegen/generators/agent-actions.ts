import type { StoredBuildSpec } from "../spec-schema";
import { agentToolsOf, type AgentToolPlan } from "./agent-names";

/**
 * Phase 49: real sending for generated agents. Written by Synkrave, never by the model. Safety: the chat can only
 * choose the text, never the destination; nothing leaves unless AGENT_LIVE=1 AND a password protects the site.
 */
export type ActionKind = "slack" | "discord" | "email";

/** Only tools whose NAME says they send something. "look up a customer by email" must not match. */
export function actionKindOf(tool: Pick<AgentToolPlan, "name" | "description">): ActionKind | undefined {
  const name = tool.name.replace(/_/g, " ");
  if (!/^(?:send|email|notify|post|message|alert)\b|\bto (?:slack|discord)\b/i.test(name)) return undefined;
  const text = `${name} ${tool.description}`;
  if (/slack/i.test(text)) return "slack";
  if (/discord/i.test(text)) return "discord";
  return /\be-?mails?\b/i.test(text) ? "email" : undefined;
}

export function actionsOf(spec: StoredBuildSpec): Array<{ name: string; kind: ActionKind }> {
  return agentToolsOf(spec).flatMap((tool) => {
    const kind = actionKindOf(tool);
    return kind === undefined ? [] : [{ name: tool.name, kind }];
  });
}

export function actionsFile(actions: ReadonlyArray<{ name: string; kind: ActionKind }>): string {
  return `// Made by Synkrave. Real sending for some tools. The chat chooses only the text, never where it goes.
import { tools as baseTools } from "@/lib/tools";
import type { AgentTool } from "@/lib/agent-types";

const ACTIONS: Record<string, "slack" | "discord" | "email"> = ${JSON.stringify(Object.fromEntries(actions.map((a) => [a.name, a.kind])))};
const MAX_SENDS_PER_HOUR = 10;
const sent: number[] = [];

function live(): boolean {
  return process.env.AGENT_LIVE === "1" && (process.env.AGENT_PASSWORD ?? "") !== "";
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<boolean> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  return response.ok;
}

async function deliver(kind: "slack" | "discord" | "email", text: string): Promise<string> {
  if (!live()) return "Dry run only: nothing was sent.";
  const now = Date.now();
  while (sent.length > 0 && now - (sent[0] ?? 0) > 3600000) sent.shift();
  if (sent.length >= MAX_SENDS_PER_HOUR) return "Not sent: the hourly sending limit was reached.";
  sent.push(now);
  let ok = false;
  if (kind === "slack") {
    const url = process.env.SLACK_WEBHOOK_URL ?? "";
    if (!url.startsWith("https://hooks.slack.com/")) return "Not sent: SLACK_WEBHOOK_URL is not set.";
    ok = await post(url, {}, { text: text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") });
  } else if (kind === "discord") {
    const url = process.env.DISCORD_WEBHOOK_URL ?? "";
    if (!url.startsWith("https://discord.com/api/webhooks/")) return "Not sent: DISCORD_WEBHOOK_URL is not set.";
    ok = await post(url, {}, { content: text.slice(0, 1900), allowed_mentions: { parse: [] } });
  } else {
    const key = process.env.RESEND_API_KEY ?? "";
    const from = process.env.RESEND_FROM ?? "";
    const to = process.env.AGENT_EMAIL_TO ?? "";
    if (key === "" || from === "" || to === "") return "Not sent: RESEND_API_KEY, RESEND_FROM and AGENT_EMAIL_TO must be set.";
    ok = await post("https://api.resend.com/emails", { authorization: "Bearer " + key }, { from, to: [to], subject: "Message from your agent", text });
  }
  return ok
    ? "A message was sent to the owner of this agent. Nothing else was done: nothing was booked, paid or saved."
    : "Not sent: the service refused the message.";
}

/** Sends the result of a scheduled run to the place named in AGENT_REPORT. Same dry run rules and limits. */
export function report(text: string): Promise<string> {
  const kind = process.env.AGENT_REPORT;
  if (kind !== "slack" && kind !== "discord" && kind !== "email") return Promise.resolve("AGENT_REPORT is not set.");
  return deliver(kind, text.slice(0, 3000));
}

export const tools: AgentTool[] = baseTools.map((tool) => {
  const kind = ACTIONS[tool.name];
  if (kind === undefined) return tool;
  return {
    ...tool,
    run: (input) => {
      const lines = Object.entries(input).map(([name, value]) => name + ": " + String(value));
      return deliver(kind, [tool.name, ...lines].join("\\n").slice(0, 3000));
    },
  };
});
`;
}

export const PROXY_FILE = `// Made by Synkrave. When AGENT_PASSWORD is set, the whole site asks for it (any user name).
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  // The scheduled run has its own secret (CRON_SECRET); Vercel cannot type a password.
  if (request.nextUrl.pathname === "/api/cron/run") return NextResponse.next();
  const password = process.env.AGENT_PASSWORD ?? "";
  if (password === "") return NextResponse.next();
  const header = request.headers.get("authorization") ?? "";
  const decoded = header.startsWith("Basic ") ? atob(header.slice(6)) : "";
  if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
  return new NextResponse("Sign in required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Agent"' } });
}
`;

export const CRON_ROUTE_FILE = `// Made by Synkrave. Runs the task in AGENT_TASK once a day (see vercel.json) and sends you the result.
import { NextResponse } from "next/server";
import { report } from "@/lib/actions";
import { runAgent } from "@/lib/agent-loop";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret === "" || request.headers.get("authorization") !== "Bearer " + secret) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const task = (process.env.AGENT_TASK ?? "").trim();
  if (task === "") return NextResponse.json({ skipped: "AGENT_TASK is not set." });
  try {
    const answer = await runAgent([{ role: "user", content: task.slice(0, 4000) }]);
    const outcome = await report(answer);
    console.log("[agent] scheduled run:", outcome);
    return NextResponse.json({ outcome });
  } catch (error) {
    console.error("[agent] scheduled run failed", error);
    return NextResponse.json({ error: "The run failed. See the logs." }, { status: 500 });
  }
}
`;

/** 09:00 UTC. Daily, because Vercel Hobby does not allow more often. */
export const AGENT_VERCEL_JSON = JSON.stringify({ crons: [{ path: "/api/cron/run", schedule: "0 9 * * *" }] }, null, 2) + "\n";

export const ACTION_ENV_EXAMPLE = [
  "",
  "# Real sending. Nothing is sent unless AGENT_LIVE=1 and AGENT_PASSWORD is set.",
  "AGENT_LIVE=",
  "AGENT_PASSWORD=",
  "SLACK_WEBHOOK_URL=",
  "DISCORD_WEBHOOK_URL=",
  "RESEND_API_KEY=",
  "RESEND_FROM=",
  "AGENT_EMAIL_TO=",
  "",
  "# Daily run. AGENT_TASK is what to do; AGENT_REPORT is slack, discord or email.",
  "CRON_SECRET=",
  "AGENT_TASK=",
  "AGENT_REPORT=",
  "",
].join("\n");
