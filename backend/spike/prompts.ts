/**
 * SPIKE ONLY. Fixed prompts so every run measures the same job. One prompt per product type.
 * Written for measurement, not as the final prompts of phases 9 to 14.
 */
import { expoScaffold, nodeScaffold, webScaffold, type FileMap } from "./scaffolds";

export type Target = "web" | "expo" | "agent" | "automation";
export type Variant = "full" | "scaffold";

export interface SpikeJob {
  readonly id: string;
  readonly target: Target;
  readonly variant: Variant;
  readonly system: string;
  readonly userPrompt: string;
  /** Files Synkrave writes itself in the scaffold variant. Empty for the full variant. */
  readonly scaffold: FileMap;
}

const COMMON_RULES = [
  "You write complete, working source code for a small project and return it ONLY by calling the emit_files tool.",
  "Every file must be complete. Never write placeholders such as TODO, 'rest of the code' or '...'.",
  "Paths are relative with forward slashes, no leading slash, no '..'.",
  "Use only the dependencies that are already listed in package.json, plus the ones you add to package.json yourself when the project has no package.json provided.",
  "Never put secrets, API keys or real personal data in code. Read secrets from environment variables.",
  "Use TypeScript with strict types. No `any`.",
  "Keep the project small and readable: between 6 and 12 files.",
].join("\n");

const WEB_RULES = [
  "Target: a Next.js 16 App Router website with Tailwind CSS v4 (the file app/globals.css already imports tailwindcss).",
  "Use server components by default and add 'use client' only where state or events are needed.",
  "No external images, fonts or scripts. Use CSS and simple inline SVG only.",
  "Make it responsive and accessible (labels on inputs, alt text, sensible headings).",
  "Data is sample data kept in a typed module. There is no backend. Forms may validate on the client and show a confirmation message.",
].join("\n");

const EXPO_RULES = [
  "Target: an Expo SDK 57 app with expo-router (file based routes in the app/ folder) and React Native 0.86.",
  "Use only React Native core components and the packages listed in package.json.",
  "Store data on the device with @react-native-async-storage/async-storage. There is no backend.",
  "Handle the empty state, loading state and keyboard on forms.",
].join("\n");

const AGENT_RULES = [
  "Target: a framework independent TypeScript project for an AI agent that calls the Anthropic Messages API with the @anthropic-ai/sdk package.",
  "Files: the agent loop, the system prompt, one file per tool, guardrails (input checks and a maximum number of loop turns), a small command line chat file, and a README that lists the environment variables.",
  "Tools use mocked sample data inside the project, no real network calls. The model id is read from the environment variable AGENT_MODEL.",
].join("\n");

const AUTOMATION_RULES = [
  "Target: a framework independent TypeScript project for an automation made of a trigger and steps.",
  "Files: trigger definitions (a webhook handler function and a schedule written as a cron string), one file per step, a typed workflow runner that passes data between steps and logs each step, connectors as interfaces with mock implementations, a dry-run file that runs the workflow with sample trigger data, and a README that lists the environment variables.",
  "No real network calls. Connectors read credentials from environment variables only.",
].join("\n");

const PROMPTS: Record<Target, string> = {
  web: "A website for a small neighbourhood bakery called Flour and Salt. Pages: home with a hero and three featured items, a menu page with categories and prices, an about page, and a contact page with an order enquiry form (name, phone, what they want, pickup date).",
  expo: "A habit tracker mobile app. Screens: a list of today's habits with a tap to complete, an add habit screen (name and a daily or weekly goal), and a progress screen that shows the last seven days as simple bars. Data stays on the phone.",
  agent: "A customer support agent for a small online shoe shop. It answers questions about order status and returns. It has two tools: lookup_order (by order number) and create_return (order number and reason). It must refuse to discuss anything unrelated to the shop and must never reveal other customers' data.",
  automation:
    "When a new sales lead arrives by webhook (name, email, company, message), score the lead from 0 to 100 with simple rules, send an email summary to the sales team, and add a row to a spreadsheet. Every day at 9 am send a digest of the leads from the last 24 hours.",
};

function rulesFor(target: Target): string {
  switch (target) {
    case "web":
      return WEB_RULES;
    case "expo":
      return EXPO_RULES;
    case "agent":
      return AGENT_RULES;
    case "automation":
      return AUTOMATION_RULES;
  }
}

function scaffoldFor(target: Target, variant: Variant): FileMap {
  if (variant === "full") {
    return {};
  }
  switch (target) {
    case "web":
      return webScaffold();
    case "expo":
      return expoScaffold();
    case "agent":
      return nodeScaffold("generated-agent");
    case "automation":
      return nodeScaffold("generated-automation");
  }
}

export function buildJob(target: Target, variant: Variant): SpikeJob {
  const scaffold = scaffoldFor(target, variant);
  const have = Object.keys(scaffold);
  const scaffoldNote =
    have.length > 0
      ? `These files already exist and you must NOT write them again: ${have.join(", ")}. Write only the other files.`
      : "No files exist yet. You must also write package.json, tsconfig.json and every config file the project needs.";
  return {
    id: `${target}-${variant}`,
    target,
    variant,
    system: `${COMMON_RULES}\n\n${rulesFor(target)}\n\n${scaffoldNote}`,
    userPrompt: PROMPTS[target],
    scaffold,
  };
}

/** web and expo are measured both ways. agent and automation only with the scaffold. */
export function jobsFor(targets: readonly Target[]): SpikeJob[] {
  const jobs: SpikeJob[] = [];
  for (const target of targets) {
    if (target === "web" || target === "expo") {
      jobs.push(buildJob(target, "scaffold"), buildJob(target, "full"));
    } else {
      jobs.push(buildJob(target, "scaffold"));
    }
  }
  return jobs;
}
