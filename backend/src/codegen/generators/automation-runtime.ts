/**
 * The fixed runtime of a generated automation project (phase 16): the types, the four connectors and the
 * workflow runner. Synkrave writes them itself and the model never does, because this is where the
 * safety lives: credentials are read from environment variables only, the generic request connector only
 * talks to hosts the customer lists, replies are clipped, a step has a time limit, and nothing goes out
 * unless AUTOMATION_LIVE=1 (otherwise every connector only says what it WOULD send).
 *
 * The text is the same for every automation. Written with String.raw (a backslash stays a backslash) and
 * without backticks or dollar braces. Nothing here was run through npm or Next (this environment cannot):
 * the pure tests compile these files with the TypeScript compiler and run them in a vm with a fake fetch.
 *
 * The Resend connector follows the Resend API as the assistant knows it. It was NOT checked against the
 * current Resend documentation (no network). Slack, Discord and the plain request connector use the
 * long-standing webhook formats.
 */

export const AUTOMATION_TYPES_FILE = String.raw`// Shared types of the automation.

export type StepStatus = "done" | "skipped";

export interface StepOutput {
  status: StepStatus;
  /** Short plain text: what the step did or found. */
  output: string;
}

export interface Connectors {
  /** An https request. The host must be listed in HTTP_ALLOWED_HOSTS. Returns a short text. */
  http: (args: { method: "GET" | "POST"; url: string; body?: unknown }) => Promise<string>;
  /** A message to the Slack incoming webhook in SLACK_WEBHOOK_URL. */
  slack: (text: string) => Promise<string>;
  /** A message to the Discord webhook in DISCORD_WEBHOOK_URL. */
  discord: (text: string) => Promise<string>;
  telegram: (text: string) => Promise<string>;
  ai: (prompt: string) => Promise<string>;
  /** An email through Resend (RESEND_API_KEY and RESEND_FROM). */
  email: (args: { to: string; subject: string; text: string }) => Promise<string>;
}

export interface RunContext {
  trigger: { id: string; type: string; payload: unknown };
  /** Results of the steps that ran before this one, by step id. */
  results: Record<string, StepOutput>;
  connectors: Connectors;
  /** True when nothing really leaves the machine. */
  dryRun: boolean;
}

export interface AutomationStep {
  id: string;
  title: string;
  /** Throw an Error to fail the step (the run stops there). */
  run: (ctx: RunContext) => Promise<StepOutput> | StepOutput;
}
`;

export const AUTOMATION_CONNECTORS_FILE = String.raw`import type { Connectors } from "@/lib/automation-types";

/**
 * The connectors. Credentials come from environment variables only. Nothing is sent unless
 * AUTOMATION_LIVE=1: in every other case a connector checks its input and returns what it WOULD send.
 */

const TIMEOUT_MS = 15000;
const MAX_RESPONSE_CHARS = 2000;
const MAX_BODY_CHARS = 20000;

export function isLive(): boolean {
  return process.env.AUTOMATION_LIVE === "1";
}

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}

/** Slack wants & < > written as entities. This also stops a message from pinging a whole channel. */
function slackSafe(text: string): string {
  return clip(text, 3000).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Retry only what cannot double send: "too many requests" (nothing was done), and server errors on a GET.
async function post(url: string, headers: Record<string, string>, body: unknown, method: "GET" | "POST", attempt = 0): Promise<string> {
  const response = await fetch(url, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body) : undefined,
    // A redirect could lead somewhere the customer did not allow, so it counts as a failure.
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (attempt < 2 && (response.status === 429 || (method === "GET" && response.status >= 500))) {
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    return post(url, headers, body, method, attempt + 1);
  }
  const text = clip(await response.text(), MAX_RESPONSE_CHARS);
  if (!response.ok) {
    // Only the status goes on, never the body, which could hold something private.
    throw new Error("The request failed with status " + response.status + ".");
  }
  return "OK " + response.status + (text === "" ? "" : ": " + text);
}

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":") || host.startsWith("[");
}

function isPrivateName(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".");
}

function allowedHosts(): string[] {
  return (process.env.HTTP_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host !== "");
}

function checkHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That is not a valid URL.");
  }
  if (url.protocol !== "https:") throw new Error("Only https addresses are allowed.");
  if (url.username !== "" || url.password !== "") throw new Error("An address with a user name or password is not allowed.");
  const host = url.hostname.toLowerCase();
  if (isIpLiteral(host) || isPrivateName(host)) throw new Error("Addresses on this machine or a private network are not allowed.");
  if (!allowedHosts().includes(host)) throw new Error("The host " + host + " is not in HTTP_ALLOWED_HOSTS.");
  return url;
}

function webhookUrl(name: string, prefixes: string[]): string {
  const value = process.env[name] ?? "";
  if (value === "") throw new Error(name + " is not set.");
  if (!prefixes.some((prefix) => value.startsWith(prefix))) throw new Error(name + " does not look like a valid webhook address.");
  return value;
}

export function makeConnectors(dryRun: boolean): Connectors {
  const json = { "content-type": "application/json" };
  let aiCalls = 0;
  return {
    telegram: async (text) => {
      const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
      const chat = process.env.TELEGRAM_CHAT_ID ?? "";
      if (!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token) || chat === "") throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must be set.");
      if (dryRun) return "[dry run] would send to Telegram: " + clip(text, 200);
      await post("https://api.telegram.org/bot" + token + "/sendMessage", json, { chat_id: chat, text: clip(text, 4000) }, "POST");
      return "Sent to Telegram.";
    },
    // One AI call costs money on your key, so a dry run does not make it and one run makes at most 5.
    ai: async (prompt) => {
      const key = process.env.ANTHROPIC_API_KEY ?? "";
      if (key === "") throw new Error("ANTHROPIC_API_KEY must be set.");
      if (dryRun) return "[dry run] would ask the AI: " + clip(prompt, 200);
      aiCalls += 1;
      if (aiCalls > 5) throw new Error("The AI limit of 5 calls in one run is reached.");
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { ...json, "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: process.env.AI_MODEL || "claude-sonnet-5-6", max_tokens: 800, messages: [{ role: "user", content: clip(prompt, 8000) }] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error("The AI request failed with status " + response.status + ".");
      const data = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
      return (data.content ?? []).map((part) => (part.type === "text" ? (part.text ?? "") : "")).join("");
    },
    http: async ({ method, url, body }) => {
      const checked = checkHttpUrl(url);
      const payload = body === undefined ? undefined : body;
      if (payload !== undefined && JSON.stringify(payload).length > MAX_BODY_CHARS) throw new Error("The request body is too long.");
      if (dryRun) return "[dry run] would send " + method + " to " + checked.hostname + checked.pathname;
      return post(checked.toString(), json, payload, method);
    },
    slack: async (text) => {
      const url = webhookUrl("SLACK_WEBHOOK_URL", ["https://hooks.slack.com/"]);
      if (dryRun) return "[dry run] would send to Slack: " + clip(text, 200);
      return post(url, json, { text: slackSafe(text) }, "POST");
    },
    discord: async (text) => {
      const url = webhookUrl("DISCORD_WEBHOOK_URL", ["https://discord.com/api/webhooks/", "https://discordapp.com/api/webhooks/"]);
      if (dryRun) return "[dry run] would send to Discord: " + clip(text, 200);
      // allowed_mentions with an empty parse list stops @everyone and @here from pinging anyone.
      return post(url, json, { content: clip(text, 1900), allowed_mentions: { parse: [] } }, "POST");
    },
    email: async ({ to, subject, text }) => {
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) throw new Error("That is not a valid email address.");
      const key = process.env.RESEND_API_KEY ?? "";
      const from = process.env.RESEND_FROM ?? "";
      if (key === "" || from === "") throw new Error("RESEND_API_KEY and RESEND_FROM must be set.");
      if (dryRun) return "[dry run] would email " + to + " with the subject: " + clip(subject, 100);
      const headers = { ...json, authorization: "Bearer " + key };
      return post("https://api.resend.com/emails", headers, { from, to: [to], subject: clip(subject, 200).replace(/[\r\n]+/g, " "), text: clip(text, 5000) }, "POST");
    },
  };
}
`;

export const AUTOMATION_WORKFLOW_FILE = String.raw`import { isLive, makeConnectors } from "@/lib/connectors";
import { steps } from "@/lib/steps";
import type { StepOutput } from "@/lib/automation-types";

/** Runs the steps in order and stops at the first failure. Returns a short report, never throws. */

export const WORKFLOW_LIMITS = {
  stepTimeoutMs: 20000,
  maxOutputChars: 1000,
} as const;

export interface StepReport {
  id: string;
  title: string;
  status: "done" | "skipped" | "failed";
  output: string;
  ms: number;
}

export interface RunReport {
  ok: boolean;
  /** True when nothing really left the machine. */
  dryRun: boolean;
  steps: StepReport[];
}

function clip(text: string): string {
  return text.length > WORKFLOW_LIMITS.maxOutputChars ? text.slice(0, WORKFLOW_LIMITS.maxOutputChars) : text;
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The step took too long.")), WORKFLOW_LIMITS.stepTimeoutMs);
  });
  return Promise.race([work, limit]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function isOutput(value: unknown): value is StepOutput {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (record.status === "done" || record.status === "skipped") && typeof record.output === "string";
}

export async function runWorkflow(trigger: { id: string; type: string }, payload: unknown, forceDryRun: boolean): Promise<RunReport> {
  const dryRun = forceDryRun || !isLive();
  const connectors = makeConnectors(dryRun);
  const results: Record<string, StepOutput> = {};
  const report: StepReport[] = [];
  let ok = true;

  for (const step of steps) {
    const started = Date.now();
    try {
      const out: unknown = await withTimeout(Promise.resolve(step.run({ trigger: { ...trigger, payload }, results: { ...results }, connectors, dryRun })));
      if (!isOutput(out)) throw new Error("The step returned something that is not a result.");
      const output = clip(out.output);
      results[step.id] = { status: out.status, output };
      report.push({ id: step.id, title: step.title, status: out.status, output, ms: Date.now() - started });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The step failed.";
      report.push({ id: step.id, title: step.title, status: "failed", output: clip(message), ms: Date.now() - started });
      ok = false;
      break;
    }
  }
  // Run history: one line per run in your host's logs.
  if (typeof console !== "undefined") {
    console.log("[run] " + JSON.stringify({ trigger: trigger.id, ok, dryRun, steps: report.map((s) => s.id + ":" + s.status) }));
  }
  if (!ok && !dryRun) await alertFailure(trigger.id, report);
  return { ok, dryRun, steps: report };
}

/** Tells the owner about a failed run, on the channel named in ALERT_CHANNEL. Never throws. */
async function alertFailure(triggerId: string, report: StepReport[]): Promise<void> {
  const channel = process.env.ALERT_CHANNEL;
  const failed = report.find((s) => s.status === "failed");
  const text = "Your automation failed. Trigger: " + triggerId + ". Step: " + (failed?.title ?? "unknown") + ". See the logs.";
  try {
    const connectors = makeConnectors(false);
    if (channel === "slack") await connectors.slack(text);
    else if (channel === "discord") await connectors.discord(text);
    else if (channel === "telegram") await connectors.telegram(text);
    else if (channel === "email") await connectors.email({ to: process.env.ALERT_EMAIL_TO ?? "", subject: "Automation failed", text });
  } catch {
    if (typeof console !== "undefined") console.error("[run] the failure alert could not be sent");
  }
}
`;
