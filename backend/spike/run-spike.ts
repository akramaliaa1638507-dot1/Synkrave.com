/**
 * SPIKE ONLY (phase 8). Measures real token cost, time and output size for one fixed prompt per
 * product type, and writes the generated files so a later step can try to build them.
 * Not part of the app: nothing in backend/src imports this folder, and tsconfig only includes src.
 *
 * Run (needs a real key and credit):  ANTHROPIC_API_KEY=... npx tsx spike/run-spike.ts
 * Dry run (no network, no key):       SPIKE_DRY_RUN=1 npx tsx spike/run-spike.ts
 *
 * Settings (all optional, environment variables):
 *   SPIKE_MODEL       API model id, default claude-fable-5-2. Must exist in spike/rates.ts.
 *   SPIKE_RUNS        runs per job, default 1.
 *   SPIKE_TARGETS     comma list of web,expo,agent,automation. Default all four.
 *   SPIKE_MAX_USD     hard stop for the whole run, default 5. A call that could pass it is skipped.
 *   SPIKE_MAX_TOKENS  output cap per call, default 24000.
 *   SPIKE_OUT         output folder, default spike-out.
 */
import { callForTool } from "../src/lib/tool-call";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { costUsd, findRates, SPIKE_RATES, type SpikeRates, type UsageNumbers } from "./rates";
import { jobsFor, type SpikeJob, type Target } from "./prompts";

const ALL_TARGETS: readonly Target[] = ["web", "expo", "agent", "automation"];
/** The backend client gives each model call 100 seconds today (backend/src/lib/anthropic.ts). */
const CURRENT_CALL_BUDGET_SECONDS = 100;
const MAX_FILE_BYTES = 200_000;

const EMIT_FILES_TOOL = {
  name: "emit_files",
  description: "Return every file of the project. Each file is complete.",
  input_schema: {
    type: "object" as const,
    properties: {
      files: {
        type: "array" as const,
        items: {
          type: "object" as const,
          properties: {
            path: { type: "string" as const, description: "Relative path with forward slashes" },
            content: { type: "string" as const, description: "Complete file content" },
          },
          required: ["path", "content"],
        },
      },
    },
    required: ["files"],
  },
};

interface RunRecord {
  jobId: string;
  run: number;
  model: string;
  status: "ok" | "failed" | "skipped_budget" | "dry_run";
  note: string;
  usage: UsageNumbers;
  usd: number;
  seconds: number;
  fitsCurrent100sBudget: boolean;
  stopReason: string;
  modelFiles: number;
  scaffoldFiles: number;
  totalBytes: number;
  rejectedPaths: string[];
  outDir: string;
}

const ZERO_USAGE: UsageNumbers = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`${name} must be a positive number, got "${raw}"`);
  }
  return n;
}

/** Built in check: the example in the official pricing page (Opus 5.5, 50,000 input of which 40,000 cache reads, 15,000 output) is $0.348 without the session fee. */
export function selfCheckCostMath(): void {
  const opus = SPIKE_RATES.find((r) => r.apiModelId === "claude-opus-5-5");
  if (opus === undefined) {
    throw new Error("self check: Opus 5.5 rates missing");
  }
  const usd = costUsd(opus, { inputTokens: 10_000, cacheReadTokens: 40_000, cacheWriteTokens: 0, outputTokens: 15_000 });
  if (Math.abs(usd - 0.348) > 0.0005) {
    throw new Error(`self check failed: expected 0.348, got ${usd}`);
  }
}

function safePath(path: string): boolean {
  if (path.length === 0 || path.length > 200) return false;
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) return false;
  return path.split("/").every((part) => part !== ".." && part !== "." && part !== "");
}

function estimateInputTokens(job: SpikeJob): number {
  // Rough guess: 3 characters per token. Only used to decide whether a call could break the budget.
  const schemaChars = JSON.stringify(EMIT_FILES_TOOL).length;
  return Math.ceil((job.system.length + job.userPrompt.length + schemaChars) / 3);
}

interface ModelCall {
  usage: UsageNumbers;
  stopReason: string;
  files: Array<{ path: string; content: string }>;
  seconds: number;
  failure?: string;
}

async function callModel(job: SpikeJob, model: string, maxTokens: number): Promise<ModelCall> {
  const started = Date.now();
  // Loaded only here so that a dry run needs no installed packages and no key.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 600_000, maxRetries: 0 });
  try {
    const message = await callForTool({
      model,
      max_tokens: maxTokens,
      system: [{ type: "text", text: job.system, cache_control: { type: "ephemeral" } }],
      tools: [EMIT_FILES_TOOL],
      tool_choice: { type: "tool", name: "emit_files" },
      messages: [{ role: "user", content: job.userPrompt }],
    }, (params) => client.messages.stream(params).finalMessage());
    const usage: UsageNumbers = {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    };
    const block = message.content.find((b) => b.type === "tool_use");
    const files: Array<{ path: string; content: string }> = [];
    let failure: string | undefined;
    if (block === undefined || block.type !== "tool_use") {
      failure = "no tool_use block in the answer";
    } else {
      const input = block.input as { files?: Array<{ path?: unknown; content?: unknown }> };
      for (const f of input.files ?? []) {
        if (typeof f.path === "string" && typeof f.content === "string") {
          files.push({ path: f.path, content: f.content });
        }
      }
      if (message.stop_reason === "max_tokens") {
        failure = "output hit max_tokens, the file list may be cut off";
      } else if (files.length === 0) {
        failure = "tool call had no valid files";
      }
    }
    return { usage, stopReason: String(message.stop_reason), files, seconds: (Date.now() - started) / 1000, failure };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return { usage: ZERO_USAGE, stopReason: "error", files: [], seconds: (Date.now() - started) / 1000, failure: text.slice(0, 300) };
  }
}

function fakeCall(job: SpikeJob, maxTokens: number): ModelCall {
  const input = estimateInputTokens(job);
  return {
    usage: { inputTokens: input, outputTokens: Math.min(maxTokens, 9000), cacheWriteTokens: 0, cacheReadTokens: 0 },
    stopReason: "dry_run",
    files: [{ path: "README.md", content: "dry run, no model was called\n" }],
    seconds: 0,
  };
}

function writeFiles(outDir: string, files: Map<string, string>): number {
  let bytes = 0;
  for (const [path, content] of files) {
    const target = join(outDir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
    bytes += Buffer.byteLength(content);
  }
  return bytes;
}

function money(n: number): string {
  return `$${n.toFixed(4)}`;
}

function summarize(records: RunRecord[], rates: SpikeRates, dryRun: boolean): string {
  const lines: string[] = [];
  lines.push(`# Spike report${dryRun ? " (DRY RUN, these are NOT measurements)" : ""}`);
  lines.push("");
  lines.push(`Model: ${rates.label} (${rates.apiModelId}). Rates from spike/rates.ts, input $${rates.inputUsdPerMTok} and output $${rates.outputUsdPerMTok} per million tokens.`);
  lines.push(`Fits today's 100 second call budget: ${CURRENT_CALL_BUDGET_SECONDS}s is what backend/src/lib/anthropic.ts allows per call.`);
  lines.push("");
  lines.push("| Job | Run | Status | Input tok | Output tok | Cache write | Cache read | USD | Seconds | Fits 100s | Files | Stop |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of records) {
    lines.push(
      `| ${r.jobId} | ${r.run} | ${r.status} | ${r.usage.inputTokens} | ${r.usage.outputTokens} | ${r.usage.cacheWriteTokens} | ${r.usage.cacheReadTokens} | ${money(r.usd)} | ${r.seconds.toFixed(1)} | ${r.fitsCurrent100sBudget ? "yes" : "NO"} | ${r.modelFiles}+${r.scaffoldFiles} | ${r.stopReason} |`,
    );
  }
  const total = records.reduce((sum, r) => sum + r.usd, 0);
  lines.push("");
  lines.push(`Total spent in this run: ${money(total)}.`);
  const notes = records.filter((r) => r.note !== "");
  if (notes.length > 0) {
    lines.push("");
    lines.push("Notes:");
    for (const r of notes) {
      lines.push(`- ${r.jobId} run ${r.run}: ${r.note}`);
    }
  }
  lines.push("");
  lines.push("Reminder: a model call failing is a result too. Credits for the real product are charged at twice this cost (PROFIT_MARGIN_MULTIPLIER in backend/src/lib/edit-pricing.ts).");
  return lines.join("\n");
}

async function main(): Promise<void> {
  selfCheckCostMath();
  const dryRun = process.env.SPIKE_DRY_RUN === "1";
  const model = process.env.SPIKE_MODEL?.trim() || "claude-fable-5-2";
  const rates = findRates(model);
  if (rates === undefined) {
    throw new Error(`SPIKE_MODEL "${model}" is not in spike/rates.ts. Known: ${SPIKE_RATES.map((r) => r.apiModelId).join(", ")}`);
  }
  if (!dryRun && !process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set (use SPIKE_DRY_RUN=1 for a dry run).");
  }
  const runs = Math.floor(envNumber("SPIKE_RUNS", 1));
  const maxUsd = envNumber("SPIKE_MAX_USD", 5);
  const maxTokens = Math.floor(envNumber("SPIKE_MAX_TOKENS", 24000));
  const outRoot = process.env.SPIKE_OUT?.trim() || "spike-out";
  const targets = (process.env.SPIKE_TARGETS ?? ALL_TARGETS.join(","))
    .split(",")
    .map((t) => t.trim())
    .filter((t): t is Target => (ALL_TARGETS as readonly string[]).includes(t));
  if (targets.length === 0) {
    throw new Error("SPIKE_TARGETS has no valid target (web, expo, agent, automation).");
  }

  mkdirSync(outRoot, { recursive: true });
  const records: RunRecord[] = [];
  let spent = 0;

  for (let run = 1; run <= runs; run += 1) {
    for (const job of jobsFor(targets)) {
      const outDir = join(outRoot, `${job.id}-run${run}`);
      const worst = costUsd(rates, { ...ZERO_USAGE, inputTokens: estimateInputTokens(job), outputTokens: maxTokens });
      if (spent + worst > maxUsd) {
        records.push({
          jobId: job.id, run, model, status: "skipped_budget",
          note: `skipped: worst case ${money(worst)} would pass the cap ${money(maxUsd)} (spent so far ${money(spent)})`,
          usage: ZERO_USAGE, usd: 0, seconds: 0, fitsCurrent100sBudget: false, stopReason: "none",
          modelFiles: 0, scaffoldFiles: 0, totalBytes: 0, rejectedPaths: [], outDir,
        });
        continue;
      }
      const call = dryRun ? fakeCall(job, maxTokens) : await callModel(job, model, maxTokens);
      const usd = costUsd(rates, call.usage);
      spent += usd;

      const merged = new Map<string, string>(Object.entries(job.scaffold));
      const rejected: string[] = [];
      let modelFiles = 0;
      for (const f of call.files) {
        if (!safePath(f.path) || Buffer.byteLength(f.content) > MAX_FILE_BYTES) {
          rejected.push(f.path);
          continue;
        }
        if (job.scaffold[f.path] !== undefined) {
          rejected.push(`${f.path} (scaffold file, model copy ignored)`);
          continue;
        }
        merged.set(f.path, f.content);
        modelFiles += 1;
      }
      const totalBytes = writeFiles(outDir, merged);
      const notes: string[] = [];
      if (call.failure !== undefined) notes.push(call.failure);
      if (rejected.length > 0) notes.push(`rejected paths: ${rejected.join("; ")}`);
      records.push({
        jobId: job.id, run, model,
        status: dryRun ? "dry_run" : call.failure === undefined ? "ok" : "failed",
        note: notes.join(" | "),
        usage: call.usage, usd, seconds: call.seconds,
        fitsCurrent100sBudget: call.seconds > 0 && call.seconds <= CURRENT_CALL_BUDGET_SECONDS,
        stopReason: call.stopReason, modelFiles, scaffoldFiles: Object.keys(job.scaffold).length,
        totalBytes, rejectedPaths: rejected, outDir,
      });
    }
  }

  const report = summarize(records, rates, dryRun);
  writeFileSync(join(outRoot, "report.json"), JSON.stringify({ model, dryRun, maxUsd, maxTokens, spent, records }, null, 2));
  writeFileSync(join(outRoot, "report.md"), `${report}\n`);
  console.log(report);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
