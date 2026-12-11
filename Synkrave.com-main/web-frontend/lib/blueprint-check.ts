/**
 * A local, instant check of a saved blueprint. It runs in the browser, costs nothing and never
 * changes the blueprint. Ported from mobile-app/lib/blueprintCheck.ts and mobile-app/lib/kindChecks.ts.
 *
 * Errors mean the blueprint is not usable. Warnings are suggestions. The blueprint arrives as loose
 * data, so every read is defensive and nothing here throws.
 *
 * For the category blueprints (website, automation, agent, app, website_app, web_platform) this does NOT repeat what the server
 * already rejects (duplicate ids, unknown references, a missing home page, condition branches).
 * It covers what the server allows on purpose: valid but thin or risky blueprints.
 */
export type CheckLevel = "error" | "warning";

export interface CheckIssue {
  level: CheckLevel;
  message: string;
}

const MAX_ISSUES = 30;
const MAX_LABEL = 60;
const MAX_NAMED = 3;

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The items of an array field that are objects. Anything else counts as nothing. */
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

/** A short name, or null when there is none. */
function readName(value: unknown): string | null {
  const trimmed = text(value);
  if (trimmed === "") return null;
  return trimmed.length > MAX_LABEL ? `${trimmed.slice(0, MAX_LABEL)}...` : trimmed;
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
      if (issues.length < MAX_ISSUES) issues.push({ level, message });
    },
  };
}

type Report = ReturnType<typeof reporter>;

function checkWebsite(doc: Rec, report: Report): void {
  const pages = list(doc, "pages");
  const sections = list(doc, "sections");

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
}

/** The app half of the checks: screens, blocks, data models and endpoints. */
function checkApp(doc: Rec, report: Report): void {
  const screens = list(doc, "screens");
  const blocks = list(doc, "blocks");
  const models = list(doc, "models");
  const endpoints = list(doc, "endpoints");

  if (screens.length === 0) {
    report.add("error", "No screens were generated.");
    return;
  }
  if (blocks.length === 0) {
    report.add("error", "No screen has any blocks, so the app has no content.");
  }
  if (!screens.some((screen) => text(screen["nav"]) === "tab")) {
    report.add("warning", "No screen is in the bottom tab bar.");
  }

  const screensWithBlocks = new Set(blocks.map((block) => text(block["screen_id"])));
  const empty = blocks.length > 0 ? screens.filter((screen) => !screensWithBlocks.has(text(screen["id"]))) : [];
  if (empty.length > 0) {
    report.add("warning", `No blocks on ${named(empty.map((screen, index) => labelOf(screen, `Screen ${index + 1}`)))}.`);
  }

  const used = new Set<string>();
  for (const block of blocks) used.add(text(block["data_model"]));
  for (const endpoint of endpoints) used.add(text(endpoint["model_id"]));
  const unused = models.filter((model) => !used.has(text(model["id"])));
  if (unused.length > 0) {
    report.add("warning", `Not used by any block or endpoint: ${named(unused.map((model, index) => labelOf(model, `Model ${index + 1}`)))}.`);
  }
  if (models.length > 0 && endpoints.length === 0) {
    report.add("warning", "There are data models but no API endpoints.");
  }
}

function checkWebPlatformData(doc: Rec, report: Report): void {
  const models = list(doc, "models");
  const endpoints = list(doc, "endpoints");

  if (models.length === 0) {
    report.add("error", "No data models were generated.");
  }
  const used = new Set<string>();
  for (const endpoint of endpoints) used.add(text(endpoint["model_id"]));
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
}

/** Steps nothing can reach from a trigger or an error fallback. Same walk as the server. */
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
    if (step === undefined || seen.has(id)) continue;
    seen.add(id);
    const next = text(step["next"]);
    if (next !== "") queue.push(next);
    for (const branch of list(step, "branches")) {
      const goto = text(branch["goto"]);
      if (goto !== "") queue.push(goto);
    }
  }
  return steps.filter((step) => !seen.has(text(step["id"])));
}

function checkAutomation(doc: Rec, report: Report): void {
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
}

function checkAgent(doc: Rec, report: Report): void {
  const profile = isRecord(doc["profile"]) ? doc["profile"] : {};
  const tools = list(doc, "tools");
  const guardrails = list(doc, "guardrails");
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
}

function fieldsOf(entity: Rec): unknown[] | null {
  for (const key of ["fields", "columns", "attributes"]) {
    const value = entity[key];
    if (Array.isArray(value)) return value;
  }
  return null;
}

function hasIdField(entityName: string, fieldNames: string[]): boolean {
  const lowered = entityName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return fieldNames.some((name) => {
    const field = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    return field === "id" || field === "uuid" || field === `${lowered}id`;
  });
}

/** The original (version 1) database-style blueprint: entities, fields and API endpoints. */
function checkLegacy(doc: Rec, report: Report): void {
  const entities = Array.isArray(doc["entities"]) ? (doc["entities"] as unknown[]) : [];
  const apis = Array.isArray(doc["apis"]) ? (doc["apis"] as unknown[]) : [];
  const seenEntities = new Set<string>();

  if (entities.length === 0) {
    report.add("error", "No entities were generated.");
  }

  entities.forEach((entity, index) => {
    if (!isRecord(entity)) {
      report.add("warning", `Entity ${index + 1} is not a valid object.`);
      return;
    }

    const name = readName(entity["name"]);
    if (name === null) {
      report.add("warning", `Entity ${index + 1} has no name.`);
    } else {
      const key = name.toLowerCase();
      if (seenEntities.has(key)) {
        report.add("warning", `"${name}" appears more than once.`);
      }
      seenEntities.add(key);
    }
    const label = name ?? `Entity ${index + 1}`;

    const fields = fieldsOf(entity);
    if (fields === null || fields.length === 0) {
      report.add("warning", `"${label}" has no fields.`);
      return;
    }

    const fieldNames: string[] = [];
    const seenFields = new Set<string>();
    for (const field of fields) {
      const fieldName = isRecord(field) ? readName(field["name"]) : readName(field);
      if (fieldName === null) {
        report.add("warning", `"${label}" has a field without a name.`);
        continue;
      }
      const key = fieldName.toLowerCase();
      if (seenFields.has(key)) {
        report.add("warning", `"${label}" has the field "${fieldName}" more than once.`);
      }
      seenFields.add(key);
      fieldNames.push(fieldName);
    }

    if (fieldNames.length > 0 && !hasIdField(label, fieldNames)) {
      report.add("warning", `"${label}" has no id field. Most tables need a primary key.`);
    }
  });

  if (apis.length === 0) {
    report.add("warning", "No API endpoints were generated.");
  }

  const seenApis = new Set<string>();
  apis.forEach((api, index) => {
    if (!isRecord(api)) {
      report.add("warning", `API endpoint ${index + 1} is not a valid object.`);
      return;
    }
    const method = readName(api["method"]);
    const route = readName(api["route"]) ?? readName(api["path"]);
    if (method === null || route === null) {
      report.add("warning", `API endpoint ${index + 1} needs a method and a route.`);
      return;
    }
    const key = `${method.toUpperCase()} ${route.toLowerCase()}`;
    if (seenApis.has(key)) {
      report.add("warning", `${method.toUpperCase()} ${route} appears more than once.`);
    }
    seenApis.add(key);
  });
}

export function checkBlueprint(blueprint: unknown, kind: string | null): CheckIssue[] {
  if (!isRecord(blueprint)) {
    return [{ level: "error", message: "The blueprint could not be read." }];
  }
  const report = reporter();
  switch (kind) {
    case "website":
      checkWebsite(blueprint, report);
      break;
    case "automation":
      checkAutomation(blueprint, report);
      break;
    case "agent":
      checkAgent(blueprint, report);
      break;
    case "app":
      checkApp(blueprint, report);
      break;
    case "website_app":
      checkWebsite(blueprint, report);
      checkApp(blueprint, report);
      break;
    case "web_platform":
      checkWebsite(blueprint, report);
      checkWebPlatformData(blueprint, report);
      break;
    case null:
      checkLegacy(blueprint, report);
      break;
    default:
      // A kind this app does not know yet: nothing to check, and nothing to complain about.
      break;
  }
  return report.issues;
}
