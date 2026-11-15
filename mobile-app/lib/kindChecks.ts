import type { KindBlueprintView } from "./api";
import type { BlueprintCheck, BlueprintStat, CheckIssue, CheckLevel } from "./blueprintCheck";

/**
 * Local checks for category blueprints (website, automation, agent, app, website_app, web_platform). Like blueprintCheck.ts for
 * the original shape: instant, free, never changes the blueprint, every read is defensive.
 *
 * What these deliberately do NOT repeat: duplicate ids, unknown references, a missing home page,
 * condition branches. The server already rejects a blueprint that breaks those (db/schema/*
 * integrity rules), so a fresh result can never fail them and a copy here would only be dead code
 * that drifts. These checks cover what the server allows on purpose: things a builder would want
 * to know about a blueprint that is valid but thin or risky.
 */

const MAX_ISSUES = 30;
const MAX_LABEL = 60;
const MAX_NAMED = 3;

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list(doc: Rec, key: string): Rec[] {
  const value = doc[key];
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function labelOf(item: Rec, fallback: string): string {
  const raw = text(item["name"]) || text(item["id"]) || fallback;
  return raw.length > MAX_LABEL ? `${raw.slice(0, MAX_LABEL)}...` : raw;
}

/** "a, b and 2 more" so one noisy blueprint cannot fill the list. */
function named(items: string[]): string {
  const shown = items.slice(0, MAX_NAMED).map((item) => `"${item}"`);
  const extra = items.length - shown.length;
  return extra > 0 ? `${shown.join(", ")} and ${extra} more` : shown.join(", ");
}

function reporter() {
  const issues: CheckIssue[] = [];
  return {
    issues,
    add(level: CheckLevel, message: string): void {
      if (issues.length < MAX_ISSUES) {
        issues.push({ level, message });
      }
    },
  };
}

type Report = ReturnType<typeof reporter>;

function finish(report: Report, stats: BlueprintStat[]): BlueprintCheck {
  return { ok: !report.issues.some((issue) => issue.level === "error"), stats, issues: report.issues };
}

interface WebsiteParts {
  pages: Rec[];
  sections: Rec[];
  forms: Rec[];
  integrations: Rec[];
}

/** The website half of the checks. Used alone for a website and together with the app or data half. */
function collectWebsite(doc: Rec, report: Report): WebsiteParts {
  const pages = list(doc, "pages");
  const sections = list(doc, "sections");
  const forms = list(doc, "forms");
  const integrations = list(doc, "integrations");

  if (pages.length === 0) {
    report.add("error", "No pages were generated.");
  }
  if (pages.length > 0 && !pages.some((page) => page["in_nav"] !== false)) {
    report.add("warning", "No page appears in the navigation.");
  }

  const withoutMeta = pages.filter((page) => text(page["meta_description"]) === "");
  if (withoutMeta.length > 0) {
    report.add("warning", `${withoutMeta.length} of ${pages.length} pages have no meta description.`);
  }

  const pagesWithSections = new Set(sections.map((section) => text(section["page_id"])));
  const empty = pages.filter((page) => !pagesWithSections.has(text(page["id"])));
  if (empty.length > 0) {
    report.add("warning", `No sections on ${named(empty.map((page, index) => labelOf(page, `Page ${index + 1}`)))}.`);
  }

  const dangling = sections.filter((section) => text(section["cta_label"]) !== "" && text(section["cta_target"]) === "");
  if (dangling.length > 0) {
    report.add("warning", `${dangling.length} button(s) have a label but nowhere to go.`);
  }

  return { pages, sections, forms, integrations };
}

function checkWebsite(doc: Rec): BlueprintCheck {
  const report = reporter();
  const { pages, sections, forms, integrations } = collectWebsite(doc, report);
  return finish(report, [
    { label: "Pages", value: pages.length },
    { label: "Sections", value: sections.length },
    { label: "Forms", value: forms.length },
    { label: "Integrations", value: integrations.length },
  ]);
}

/** The data half shared by app, website_app and web_platform: models, endpoints and sign-in. */
function collectData(doc: Rec, report: Report): { models: Rec[]; endpoints: Rec[] } {
  const models = list(doc, "models");
  const endpoints = list(doc, "endpoints");

  if (models.length === 0) {
    report.add("error", "No data models were generated.");
  }
  const used = new Set<string>(endpoints.map((endpoint) => text(endpoint["model_id"])));
  const unused = models.filter((model) => !used.has(text(model["id"])));
  if (unused.length > 0) {
    report.add("warning", `Not used by any endpoint: ${named(unused.map((model, index) => labelOf(model, `Model ${index + 1}`)))}.`);
  }
  if (models.length > 0 && endpoints.length === 0) {
    report.add("warning", "There are data models but no API endpoints.");
  }

  const stack = isRecord(doc["stack"]) ? doc["stack"] : {};
  if (text(stack["login"]) === "none") {
    const needSignIn = endpoints.filter((endpoint) => text(endpoint["auth"]) !== "public").length;
    if (needSignIn > 0) {
      report.add("warning", `Sign-in is off, but ${needSignIn} ${needSignIn === 1 ? "endpoint needs" : "endpoints need"} a signed-in person.`);
    }
  }
  return { models, endpoints };
}

/** The screens half of an app. */
function collectScreens(doc: Rec, report: Report): { screens: Rec[]; blocks: Rec[] } {
  const screens = list(doc, "screens");
  const blocks = list(doc, "blocks");

  if (screens.length === 0) {
    report.add("error", "No screens were generated.");
  }
  const withBlocks = new Set(blocks.map((block) => text(block["screen_id"])));
  const bare = screens.filter((screen) => !withBlocks.has(text(screen["id"])));
  if (screens.length > 0 && bare.length > 0) {
    report.add("warning", `Nothing on ${named(bare.map((screen, index) => labelOf(screen, `Screen ${index + 1}`)))}.`);
  }
  return { screens, blocks };
}

function checkApp(doc: Rec): BlueprintCheck {
  const report = reporter();
  const { screens, blocks } = collectScreens(doc, report);
  const { models, endpoints } = collectData(doc, report);
  return finish(report, [
    { label: "Screens", value: screens.length },
    { label: "Blocks", value: blocks.length },
    { label: "Models", value: models.length },
    { label: "Endpoints", value: endpoints.length },
  ]);
}

function checkWebsiteApp(doc: Rec): BlueprintCheck {
  const report = reporter();
  const { pages, sections } = collectWebsite(doc, report);
  const { screens } = collectScreens(doc, report);
  const { models, endpoints } = collectData(doc, report);
  return finish(report, [
    { label: "Pages", value: pages.length },
    { label: "Sections", value: sections.length },
    { label: "Screens", value: screens.length },
    { label: "Models", value: models.length },
    { label: "Endpoints", value: endpoints.length },
  ]);
}

function checkWebPlatform(doc: Rec): BlueprintCheck {
  const report = reporter();
  const { pages, sections } = collectWebsite(doc, report);
  const { models, endpoints } = collectData(doc, report);
  return finish(report, [
    { label: "Pages", value: pages.length },
    { label: "Sections", value: sections.length },
    { label: "Models", value: models.length },
    { label: "Endpoints", value: endpoints.length },
  ]);
}

/** Steps nothing can reach from a trigger or an error fallback. Same walk as the server's findUnreachableSteps. */
function unreachableSteps(steps: Rec[], triggers: Rec[], policies: Rec[]): Rec[] {
  const byId = new Map<string, Rec>();
  for (const step of steps) {
    byId.set(text(step["id"]), step);
  }
  const seen = new Set<string>();
  const queue: string[] = [
    ...triggers.map((trigger) => text(trigger["starts_at"])),
    ...policies.map((policy) => text(policy["fallback_step"])),
  ].filter((id) => id !== "");

  while (queue.length > 0) {
    const id = queue.pop() as string;
    const step = byId.get(id);
    if (step === undefined || seen.has(id)) {
      continue;
    }
    seen.add(id);
    const next = text(step["next"]);
    if (next !== "") {
      queue.push(next);
    }
    for (const branch of list(step, "branches")) {
      const goto = text(branch["goto"]);
      if (goto !== "") {
        queue.push(goto);
      }
    }
  }
  return steps.filter((step) => !seen.has(text(step["id"])));
}

function checkAutomation(doc: Rec): BlueprintCheck {
  const report = reporter();
  const triggers = list(doc, "triggers");
  const steps = list(doc, "steps");
  const integrations = list(doc, "integrations");
  const policies = list(doc, "error_policies");

  if (triggers.length === 0) {
    report.add("error", "No trigger was generated, so nothing would start this automation.");
  }
  if (steps.length === 0) {
    report.add("error", "No steps were generated.");
  }

  const unreachable = unreachableSteps(steps, triggers, policies);
  if (unreachable.length > 0) {
    report.add(
      "warning",
      `${unreachable.length} step(s) can't be reached from a trigger: ${named(unreachable.map((step, index) => labelOf(step, `Step ${index + 1}`)))}.`,
    );
  }

  if (steps.length > 0 && policies.length === 0) {
    report.add("warning", "No error handling is defined. A failed step would stop the run with no alert.");
  }

  const listed = new Set(integrations.map((integration) => text(integration["app"]).toLowerCase()));
  const used = [...new Set(steps.map((step) => text(step["app"])).filter((app) => app !== ""))];
  const unlisted = used.filter((app) => !listed.has(app.toLowerCase()));
  if (unlisted.length > 0) {
    report.add(
      "warning",
      `${named(unlisted)} ${unlisted.length === 1 ? "is" : "are"} used in steps but not listed as an integration.`,
    );
  }

  return finish(report, [
    { label: "Triggers", value: triggers.length },
    { label: "Steps", value: steps.length },
    { label: "Integrations", value: integrations.length },
    { label: "Error policies", value: policies.length },
  ]);
}

function checkAgent(doc: Rec): BlueprintCheck {
  const report = reporter();
  const profile = isRecord(doc["profile"]) ? doc["profile"] : {};
  const tools = list(doc, "tools");
  const guardrails = list(doc, "guardrails");
  const workflows = list(doc, "workflows");
  const handoffs = list(doc, "handoffs");
  const evalCases = list(doc, "eval_cases");

  if (text(profile["role"]) === "") {
    report.add("error", "The agent has no role.");
  }
  if (guardrails.length === 0) {
    report.add("error", "No guardrails were generated.");
  }
  if (text(profile["system_prompt"]) === "") {
    report.add("warning", "There is no system prompt outline.");
  }

  const guarded = new Set<string>();
  for (const rule of guardrails) {
    const ids = rule["tool_ids"];
    if (Array.isArray(ids)) {
      ids.forEach((id) => guarded.add(text(id)));
    }
  }
  const unchecked = tools.filter(
    (tool) => text(tool["side_effect"]) !== "read_only" && tool["needs_approval"] !== true && !guarded.has(text(tool["id"])),
  );
  if (unchecked.length > 0) {
    report.add(
      "warning",
      `${named(unchecked.map((tool, index) => labelOf(tool, `Tool ${index + 1}`)))} can change data with no approval step or guardrail.`,
    );
  }

  if (handoffs.length === 0) {
    report.add("warning", "No handoff is defined for when the agent can't help.");
  }
  if (evalCases.length === 0) {
    report.add("warning", "No test scenarios were generated.");
  }

  return finish(report, [
    { label: "Tools", value: tools.length },
    { label: "Guardrails", value: guardrails.length },
    { label: "Workflows", value: workflows.length },
    { label: "Handoffs", value: handoffs.length },
    { label: "Test cases", value: evalCases.length },
  ]);
}

export function checkKindBlueprint(blueprint: KindBlueprintView): BlueprintCheck {
  switch (blueprint.kind) {
    case "website":
      return checkWebsite(blueprint);
    case "automation":
      return checkAutomation(blueprint);
    case "agent":
      return checkAgent(blueprint);
    case "app":
      return checkApp(blueprint);
    case "website_app":
      return checkWebsiteApp(blueprint);
    case "web_platform":
      return checkWebPlatform(blueprint);
    default:
      return { ok: true, stats: [], issues: [] };
  }
}
