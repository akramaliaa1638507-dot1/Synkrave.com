import type { AgentBlueprint } from "../db/schema/agent-blueprint";
import type { AppBlueprint } from "../db/schema/app-blueprint";
import { findUnreachableSteps, type AutomationBlueprint } from "../db/schema/automation-blueprint";
import type { BlueprintKind } from "../db/schema/blueprint-common";
import { KIND_COLLECTIONS, KIND_OBJECT_FIELDS, type KindBlueprint } from "../db/schema/blueprint-kinds";
import type { WebsiteAppBlueprint } from "../db/schema/website-app-blueprint";
import type { WebPlatformBlueprint } from "../db/schema/web-platform-blueprint";
import type { WebsiteBlueprint } from "../db/schema/website-blueprint";

/**
 * Blueprint health check (Phase 3, Bug Fixer step A). Pure: no database, no network, no AI, free.
 *
 * What this is NOT: a second validator. validateKindBlueprint already guarantees unique ids,
 * every id reference resolving (page_id, starts_at, next, goto, tool_ids, tool_id, ...), a home
 * page, valid branch counts and "irreversible tools need approval". A blueprint that reaches this
 * file has passed all of that, so none of it is re-checked here.
 *
 * What it checks instead is what the schema allows on purpose: things that are valid but thin,
 * unfinished or risky. Input must be the validated blueprint (assertEditableBlueprint(...).data),
 * never raw database JSON.
 *
 * Every issue carries two texts:
 *   message  for the person. May include a short name taken from the blueprint.
 *   fix      for the AI. Built only from ids (which the schema restricts to prefix_snake_case) and
 *            fixed wording, so blueprint text can never reach the model through the fix request.
 *
 * Severity: "error" means the blueprint cannot do its job at all (no trigger, no role).
 * "warning" means it works but is incomplete or risky.
 */

export type HealthSeverity = "error" | "warning";

export interface HealthIssue {
  /** Unique within one report and stable between runs: `${code}:${subject}`. */
  readonly id: string;
  readonly code: string;
  readonly severity: HealthSeverity;
  /** The collection the item lives in (`pages`, `steps`, ...). Null for whole-blueprint issues. */
  readonly collection: string | null;
  /** The item's stable id. Null for whole-blueprint issues. */
  readonly itemId: string | null;
  readonly message: string;
  readonly fix: string;
}

export interface BlueprintHealthReport {
  readonly kind: BlueprintKind;
  /** The revision that was checked. A fix must be applied against this same revision. */
  readonly revision: number;
  /** Errors first, then warnings, each group in the order found. Capped at MAX_REPORTED_ISSUES. */
  readonly issues: HealthIssue[];
  readonly errors: number;
  readonly warnings: number;
  /** Number of issues found before the cap. */
  readonly total: number;
  readonly truncated: boolean;
}

export const MAX_REPORTED_ISSUES = 60;
/** One fix run handles at most this many issues, so the patch stays small and cheap. */
export const MAX_FIX_ISSUES = 8;
/** Stay under the edit pipeline's 2000 character instruction limit with room to spare. */
const MAX_FIX_INSTRUCTION_CHARS = 1800;
const MAX_NAME_CHARS = 40;
const MAX_HISTORY_LABEL_CHARS = 200;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

interface AddInput {
  code: string;
  severity: HealthSeverity;
  collection: string | null;
  itemId: string | null;
  /** Overrides the id suffix when one item can raise the same code more than once. */
  subject?: string;
  message: string;
  fix: string;
}

class Collector {
  readonly issues: HealthIssue[] = [];
  private readonly seen = new Set<string>();

  add(input: AddInput): void {
    const id = `${input.code}:${input.subject ?? input.itemId ?? "root"}`;
    if (this.seen.has(id)) {
      return;
    }
    this.seen.add(id);
    this.issues.push({
      id,
      code: input.code,
      severity: input.severity,
      collection: input.collection,
      itemId: input.itemId,
      message: input.message,
      fix: input.fix,
    });
  }
}

function short(text: string, max = MAX_NAME_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}

function blank(value: string): boolean {
  return value.trim() === "";
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "item";
}

/** "TBD", "TODO", lorem ipsum, "[Your Company]" and similar leftovers. */
const PLACEHOLDER = /lorem ipsum|\bTBD\b|\bTODO\b|\bFIXME\b|\[(?:insert|your|add|company|business|brand|name)[^\]]{0,40}\]|\bx{4,}\b/i;

function hasPlaceholder(value: unknown, depth = 0): boolean {
  if (depth > 6) {
    return false;
  }
  if (typeof value === "string") {
    return PLACEHOLDER.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((entry) => hasPlaceholder(entry, depth + 1));
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>).some((entry) => hasPlaceholder(entry, depth + 1));
  }
  return false;
}

/** Cta targets that leave the site or the page, so they are not looked up among the pages. */
function isExternalTarget(target: string): boolean {
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(target);
}

const TEMPLATE_REF = /\{\{\s*([^{}]+?)\s*\}\}/g;

function templateRefs(text: string): string[] {
  const refs: string[] = [];
  for (const match of text.matchAll(TEMPLATE_REF)) {
    refs.push(match[1].trim());
  }
  return refs;
}

/* -------------------------------------------------------------------------- */
/* Website                                                                    */
/* -------------------------------------------------------------------------- */

function checkApp(doc: AppBlueprint, out: Collector): void {
  const { screens, blocks, models, endpoints } = doc;

  if (screens.length === 0) {
    out.add({
      code: "no_screens",
      severity: "error",
      collection: "screens",
      itemId: null,
      message: "The app has no screens.",
      fix: "The app has no screens: add a home screen with route / and the other screens this app needs.",
    });
    return;
  }

  if (blocks.length === 0) {
    out.add({
      code: "no_blocks",
      severity: "error",
      collection: "blocks",
      itemId: null,
      message: "No screen has any blocks, so the app has no content.",
      fix: "No screen has blocks: add two or three blocks to the home screen that fit the app's purpose.",
    });
  }

  if (!screens.some((screen) => screen.nav === "tab")) {
    out.add({
      code: "no_tabs",
      severity: "warning",
      collection: "screens",
      itemId: null,
      message: "No screen is in the bottom tab bar.",
      fix: "No screen is in the tab bar: set nav to tab on the three to five main screens.",
    });
  }

  const screensWithBlocks = new Set(blocks.map((block) => block.screen_id));
  for (const screen of screens) {
    if (blocks.length > 0 && !screensWithBlocks.has(screen.id)) {
      out.add({
        code: "screen_no_blocks",
        severity: "warning",
        collection: "screens",
        itemId: screen.id,
        message: `The screen "${short(screen.name)}" has no blocks.`,
        fix: `Screen ${screen.id} has no blocks: add blocks to it that fit its purpose.`,
      });
    }
  }

  const usedModels = new Set<string>();
  for (const block of blocks) {
    if (block.data_model !== "") {
      usedModels.add(block.data_model);
    }
  }
  for (const endpoint of endpoints) {
    if (endpoint.model_id !== "") {
      usedModels.add(endpoint.model_id);
    }
  }
  for (const model of models) {
    if (!usedModels.has(model.id)) {
      out.add({
        code: "model_unused",
        severity: "warning",
        collection: "models",
        itemId: model.id,
        message: `The data model "${short(model.name)}" is not used by any block or endpoint.`,
        fix: `Model ${model.id} is not used: connect it to a block through data_model and to an endpoint through model_id, or remove it.`,
      });
    }
  }

  if (models.length > 0 && endpoints.length === 0) {
    out.add({
      code: "no_endpoints",
      severity: "warning",
      collection: "endpoints",
      itemId: null,
      message: "The app has data models but no API endpoints.",
      fix: "The app has models but no endpoints: add the API routes the screens need to read and change that data.",
    });
  }
}

/** The data half of a web platform (it has no screens, so checkApp does not apply). */
function checkWebPlatformData(doc: WebPlatformBlueprint, out: Collector): void {
  const { models, endpoints } = doc;

  if (models.length === 0) {
    out.add({
      code: "no_models",
      severity: "error",
      collection: "models",
      itemId: null,
      message: "The platform has no data models.",
      fix: "The platform has no models: add the data models the pages need to store and show.",
    });
  }

  const usedModels = new Set<string>();
  for (const endpoint of endpoints) {
    if (endpoint.model_id !== "") {
      usedModels.add(endpoint.model_id);
    }
  }
  for (const model of models) {
    if (!usedModels.has(model.id)) {
      out.add({
        code: "model_unused",
        severity: "warning",
        collection: "models",
        itemId: model.id,
        message: `The data model "${short(model.name)}" is not used by any endpoint.`,
        fix: `Model ${model.id} is not used: connect it to an endpoint through model_id, or remove it.`,
      });
    }
  }

  if (models.length > 0 && endpoints.length === 0) {
    out.add({
      code: "no_endpoints",
      severity: "warning",
      collection: "endpoints",
      itemId: null,
      message: "The platform has data models but no API endpoints.",
      fix: "The platform has models but no endpoints: add the API routes the pages need to read and change that data.",
    });
  }

  if (doc.stack.login === "none") {
    const protectedCount = endpoints.filter((endpoint) => endpoint.auth !== "public").length;
    if (protectedCount > 0) {
      out.add({
        code: "login_off_protected_endpoints",
        severity: "warning",
        collection: null,
        itemId: null,
        subject: "login",
        message: `Sign-in is off, but ${protectedCount} ${protectedCount === 1 ? "endpoint needs" : "endpoints need"} a signed-in person.`,
        fix: "Sign-in is set to none but some endpoints are not public: set the stack login to email, or set those endpoints to public.",
      });
    }
  }
}

function checkWebsite(doc: WebsiteBlueprint, out: Collector): void {
  const { pages, sections, forms } = doc;

  if (pages.length === 0) {
    out.add({
      code: "no_pages",
      severity: "error",
      collection: "pages",
      itemId: null,
      message: "The site has no pages.",
      fix: "The site has no pages: add a home page with path / and the other pages this site needs.",
    });
    return;
  }

  if (sections.length === 0) {
    out.add({
      code: "no_sections",
      severity: "error",
      collection: "sections",
      itemId: null,
      message: "No page has any sections, so the site has no content.",
      fix: "No page has sections: add two or three sections to the home page that fit the site's purpose.",
    });
  }

  if (!pages.some((page) => page.in_nav)) {
    out.add({
      code: "no_nav",
      severity: "warning",
      collection: "pages",
      itemId: null,
      message: "No page appears in the navigation.",
      fix: "No page is shown in the navigation: set in_nav to true on the main pages.",
    });
  }

  const pagesWithSections = new Set(sections.map((section) => section.page_id));
  const linked = new Set<string>();
  for (const section of sections) {
    if (section.cta_target !== "") {
      linked.add(section.cta_target);
    }
  }
  const pagePaths = new Set(pages.map((page) => page.path));

  for (const page of pages) {
    const name = short(page.name);

    if (sections.length > 0 && !pagesWithSections.has(page.id)) {
      out.add({
        code: "page_no_sections",
        severity: "warning",
        collection: "pages",
        itemId: page.id,
        message: `The page "${name}" has no sections.`,
        fix: `Page ${page.id} has no sections: add sections to it that fit its purpose.`,
      });
    }
    if (blank(page.meta_description)) {
      out.add({
        code: "page_no_meta",
        severity: "warning",
        collection: "pages",
        itemId: page.id,
        message: `The page "${name}" has no meta description.`,
        fix: `Page ${page.id} has no meta_description: write one under 160 characters.`,
      });
    }
    if (page.path !== "/" && !page.in_nav && !linked.has(page.id) && !linked.has(page.path)) {
      out.add({
        code: "page_orphan",
        severity: "warning",
        collection: "pages",
        itemId: page.id,
        message: `The page "${name}" is not in the navigation and no button links to it.`,
        fix: `Page ${page.id} is not in the navigation and nothing links to it: either set in_nav to true, or point a button's cta_target at it.`,
      });
    }
  }

  for (const section of sections) {
    const where = `section "${short(section.heading !== "" ? section.heading : section.type)}"`;

    if (blank(section.heading) && blank(section.body) && section.items.length === 0) {
      out.add({
        code: "section_empty",
        severity: "warning",
        collection: "sections",
        itemId: section.id,
        message: `The ${where} is empty.`,
        fix: `Section ${section.id} is empty: give it a heading and content that fit its type.`,
      });
    }
    if (section.cta_label !== "" && section.cta_target === "") {
      out.add({
        code: "cta_no_target",
        severity: "warning",
        collection: "sections",
        itemId: section.id,
        message: `A button in the ${where} has a label but nowhere to go.`,
        fix: `Section ${section.id} has a cta_label but no cta_target: set cta_target to the id of the page it should open.`,
      });
    }
    if (section.cta_target !== "" && section.cta_label === "") {
      out.add({
        code: "cta_no_label",
        severity: "warning",
        collection: "sections",
        itemId: section.id,
        message: `A button in the ${where} has a target but no label.`,
        fix: `Section ${section.id} has a cta_target but no cta_label: write a short button label.`,
      });
    }
    const target = section.cta_target;
    if (
      target !== "" &&
      !target.startsWith("page_") &&
      !isExternalTarget(target) &&
      !pagePaths.has(target.split(/[?#]/)[0])
    ) {
      out.add({
        code: "cta_target_unknown",
        severity: "warning",
        collection: "sections",
        itemId: section.id,
        message: `A button in the ${where} goes to "${short(target)}", which is not a page or a web address.`,
        fix: `Section ${section.id} has a cta_target that is neither a page nor a full web address: set it to the id of an existing page, or to a complete https:// address.`,
      });
    }
  }

  for (const form of forms) {
    const name = short(form.name);
    if (form.placed_on === "") {
      out.add({
        code: "form_not_placed",
        severity: "warning",
        collection: "forms",
        itemId: form.id,
        message: `The form "${name}" is not placed on any page.`,
        fix: `Form ${form.id} is not placed on a page: set placed_on to the id of the page that should show it.`,
      });
    }
    if (form.fields.length === 0) {
      out.add({
        code: "form_no_fields",
        severity: "warning",
        collection: "forms",
        itemId: form.id,
        message: `The form "${name}" has no fields.`,
        fix: `Form ${form.id} has no fields: add the fields it needs.`,
      });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Automation                                                                 */
/* -------------------------------------------------------------------------- */

function checkAutomation(doc: AutomationBlueprint, out: Collector): void {
  const { triggers, steps, integrations, error_policies: policies, variables } = doc;

  if (triggers.length === 0) {
    out.add({
      code: "no_triggers",
      severity: "error",
      collection: "triggers",
      itemId: null,
      message: "There is no trigger, so nothing would start this automation.",
      fix: "The automation has no trigger: add one that starts at the first step of the flow.",
    });
  }
  if (steps.length === 0) {
    out.add({
      code: "no_steps",
      severity: "error",
      collection: "steps",
      itemId: null,
      message: "The automation has no steps.",
      fix: "The automation has no steps: add the steps it needs and point a trigger's starts_at at the first one.",
    });
  }

  const unreachable = steps.length > 0 && triggers.length > 0 ? findUnreachableSteps(doc) : [];
  const unreachableSet = new Set(unreachable);
  for (const stepId of unreachable) {
    const step = steps.find((candidate) => candidate.id === stepId);
    out.add({
      code: "step_unreachable",
      severity: "warning",
      collection: "steps",
      itemId: stepId,
      message: `The step "${short(step?.name ?? stepId)}" can't be reached from any trigger.`,
      fix: `Step ${stepId} can't be reached from a trigger: connect it into the flow by setting an earlier step's next to it, or remove it and repair anything that pointed at it.`,
    });
  }

  if (steps.length > 0 && triggers.length > 0) {
    const reachable = steps.filter((step) => !unreachableSet.has(step.id));
    if (reachable.length > 0 && !reachable.some((step) => step.next === "")) {
      out.add({
        code: "flow_no_exit",
        severity: "warning",
        collection: "steps",
        itemId: null,
        message: "Every step leads to another step, so the flow never ends.",
        fix: "Every step has a next step, so the flow never ends: leave the next of the final step empty, or end it with a step of type stop.",
      });
    }
  }

  for (const step of steps) {
    const name = short(step.name);
    if (step.next === step.id) {
      out.add({
        code: "step_self_next",
        severity: "warning",
        collection: "steps",
        itemId: step.id,
        message: `The step "${name}" points to itself as its next step.`,
        fix: `Step ${step.id} has itself as next: point next at the real following step, or leave it empty if the flow ends here.`,
      });
    }
    if (step.type === "action" && blank(step.app)) {
      out.add({
        code: "action_no_app",
        severity: "warning",
        collection: "steps",
        itemId: step.id,
        message: `The action "${name}" doesn't say which app it uses.`,
        fix: `Step ${step.id} is an action with no app: set app and operation.`,
      });
    }
  }

  if (steps.length > 0 && policies.length === 0) {
    out.add({
      code: "no_error_policies",
      severity: "warning",
      collection: "error_policies",
      itemId: null,
      message: "No error handling is defined. A failed step would stop the run with no alert.",
      fix: "There is no error handling: add an error policy with applies_to all that notifies someone when a step fails.",
    });
  }

  for (const policy of policies) {
    if (policy.strategy === "retry" && policy.max_retries === 0) {
      out.add({
        code: "retry_no_count",
        severity: "warning",
        collection: "error_policies",
        itemId: policy.id,
        message: "An error policy retries but allows zero retries.",
        fix: `Error policy ${policy.id} uses retry with max_retries 0: set max_retries to a sensible number between 1 and 5.`,
      });
    }
    if (policy.strategy === "notify" && blank(policy.notify)) {
      out.add({
        code: "notify_no_target",
        severity: "warning",
        collection: "error_policies",
        itemId: policy.id,
        message: "An error policy notifies someone but doesn't say who.",
        fix: `Error policy ${policy.id} uses notify with no recipient: describe who or what gets notified.`,
      });
    }
  }

  for (const trigger of triggers) {
    const name = short(trigger.name);
    if (trigger.type === "app_event" && blank(trigger.app)) {
      out.add({
        code: "trigger_no_app",
        severity: "warning",
        collection: "triggers",
        itemId: trigger.id,
        message: `The trigger "${name}" waits for an app event but doesn't say which app.`,
        fix: `Trigger ${trigger.id} is an app_event with no app: set app.`,
      });
    }
    if (trigger.type === "schedule" && trigger.settings.length === 0) {
      out.add({
        code: "trigger_no_schedule",
        severity: "warning",
        collection: "triggers",
        itemId: trigger.id,
        message: `The trigger "${name}" runs on a schedule but has no schedule.`,
        fix: `Trigger ${trigger.id} is a schedule with no settings: add settings that say when it runs.`,
      });
    }
  }

  // Apps used by steps and triggers but missing from the integrations list.
  const listed = new Set(integrations.map((integration) => integration.app.trim().toLowerCase()));
  const missing = new Map<string, { app: string; firstId: string }>();
  const noteApp = (app: string, ownerId: string): void => {
    const key = app.trim().toLowerCase();
    if (key !== "" && !listed.has(key) && !missing.has(key)) {
      missing.set(key, { app: app.trim(), firstId: ownerId });
    }
  };
  triggers.forEach((trigger) => noteApp(trigger.app, trigger.id));
  steps.forEach((step) => noteApp(step.app, step.id));
  for (const [key, entry] of missing) {
    out.add({
      code: "integration_missing",
      severity: "warning",
      collection: "integrations",
      itemId: null,
      subject: slug(key),
      message: `"${short(entry.app)}" is used but not listed as an integration.`,
      fix: `The app used by ${entry.firstId} is not listed in integrations: add an integration for it, including how it signs in.`,
    });
  }

  // {{...}} references. The schema does not check these, so a typo here is silent.
  const stepIds = new Set(steps.map((step) => step.id));
  const variableKeys = new Set<string>();
  for (const variable of variables) {
    variableKeys.add(variable.name.trim().toLowerCase());
    variableKeys.add(variable.id.toLowerCase());
  }
  const usedVariableKeys = new Set<string>();

  const scan = (ownerCollection: "steps" | "triggers", ownerId: string, ownerName: string, texts: string[]): void => {
    const unknown: string[] = [];
    for (const text of texts) {
      for (const ref of templateRefs(text)) {
        const lower = ref.toLowerCase();
        const head = lower.split(".")[0].trim();
        if (variableKeys.has(lower)) {
          usedVariableKeys.add(lower);
        } else if (variableKeys.has(head)) {
          usedVariableKeys.add(head);
        } else if (head === "trigger" || stepIds.has(head)) {
          continue;
        } else if (!unknown.includes(ref)) {
          unknown.push(ref);
        }
      }
    }
    if (unknown.length > 0) {
      const shown = unknown.slice(0, 2).map((ref) => `{{${short(ref, 30)}}}`).join(", ");
      out.add({
        code: "ref_unknown",
        severity: "warning",
        collection: ownerCollection,
        itemId: ownerId,
        message: `"${short(ownerName)}" refers to ${shown}, which is not a step, the trigger or a variable.`,
        fix: `${ownerId} contains a {{...}} reference that matches no step id, no variable name and not "trigger": correct the reference, or add the missing variable.`,
      });
    }
  };

  for (const step of steps) {
    scan("steps", step.id, step.name, [
      step.description,
      ...step.inputs.map((pair) => pair.value),
      ...step.branches.map((branch) => branch.condition),
    ]);
  }
  for (const trigger of triggers) {
    scan("triggers", trigger.id, trigger.name, [trigger.description, ...trigger.settings.map((pair) => pair.value)]);
  }

  if (steps.length > 0) {
    for (const variable of variables) {
      const used = usedVariableKeys.has(variable.name.trim().toLowerCase()) || usedVariableKeys.has(variable.id.toLowerCase());
      if (!used) {
        out.add({
          code: "variable_unused",
          severity: "warning",
          collection: "variables",
          itemId: variable.id,
          message: `The variable "${short(variable.name)}" is never used by a step.`,
          fix: `Variable ${variable.id} is never referenced: either use it as {{its name}} in the step input that needs it, or remove it.`,
        });
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Agent                                                                      */
/* -------------------------------------------------------------------------- */

function checkAgent(doc: AgentBlueprint, out: Collector): void {
  const { profile, memory, tools, guardrails, workflows, handoffs, channels, eval_cases: evalCases } = doc;

  if (blank(profile.role)) {
    out.add({
      code: "no_role",
      severity: "error",
      collection: null,
      itemId: null,
      subject: "profile_role",
      message: "The agent has no role.",
      fix: "The agent has no role: set profile.role to a short description of who the agent is.",
    });
  }
  if (guardrails.length === 0) {
    out.add({
      code: "no_guardrails",
      severity: "error",
      collection: "guardrails",
      itemId: null,
      message: "The agent has no guardrails.",
      fix: "The agent has no guardrails: add rules for what it must never do, and when it must stop and hand over.",
    });
  }
  if (blank(profile.system_prompt)) {
    out.add({
      code: "no_system_prompt",
      severity: "warning",
      collection: null,
      itemId: null,
      subject: "profile_system_prompt",
      message: "There is no system prompt outline.",
      fix: "profile.system_prompt is empty: write a short outline of the agent's instructions from its role, goal and tone.",
    });
  }
  if (channels.length === 0) {
    out.add({
      code: "no_channels",
      severity: "warning",
      collection: "channels",
      itemId: null,
      message: "The agent has no channel, so there is nowhere for people to talk to it.",
      fix: "The agent has no channels: add the channel people will use to reach it.",
    });
  }
  if (handoffs.length === 0) {
    out.add({
      code: "no_handoffs",
      severity: "warning",
      collection: "handoffs",
      itemId: null,
      message: "No handoff is defined for when the agent can't help.",
      fix: "The agent has no handoffs: add one for when it cannot help, sending the person to a human.",
    });
  }
  if (evalCases.length === 0) {
    out.add({
      code: "no_eval_cases",
      severity: "warning",
      collection: "eval_cases",
      itemId: null,
      message: "There are no test scenarios.",
      fix: "The agent has no eval cases: add three test scenarios with the expected behaviour.",
    });
  }
  if (memory.long_term !== "none" && memory.remember.length === 0) {
    out.add({
      code: "memory_no_topics",
      severity: "warning",
      collection: null,
      itemId: null,
      subject: "memory",
      message: "Long-term memory is on but nothing is listed to remember.",
      fix: "memory.long_term is on but memory.remember is empty: list what the agent should remember.",
    });
  }

  const guarded = new Set<string>();
  const referenced = new Set<string>();
  for (const rule of guardrails) {
    rule.tool_ids.forEach((id) => {
      guarded.add(id);
      referenced.add(id);
    });
  }
  for (const workflow of workflows) {
    workflow.steps.forEach((step) => {
      if (step.tool_id !== "") {
        referenced.add(step.tool_id);
      }
    });
  }

  for (const tool of tools) {
    const name = short(tool.name);
    if (tool.side_effect !== "read_only" && !tool.needs_approval && !guarded.has(tool.id)) {
      out.add({
        code: "tool_unchecked",
        severity: "warning",
        collection: "tools",
        itemId: tool.id,
        message: `The tool "${name}" can change data with no approval step or guardrail.`,
        fix: `Tool ${tool.id} can change data with no approval or guardrail: set needs_approval to true, or add a guardrail that lists it in tool_ids.`,
      });
    }
    if (workflows.length > 0 && !referenced.has(tool.id)) {
      out.add({
        code: "tool_unused",
        severity: "warning",
        collection: "tools",
        itemId: tool.id,
        message: `The tool "${name}" is not used by any workflow or guardrail.`,
        fix: `Tool ${tool.id} is not used by any workflow step or guardrail: add it to the workflow step that needs it, or remove it.`,
      });
    }
    if (tool.kind === "handoff" && handoffs.length === 0) {
      out.add({
        code: "handoff_tool_no_handoff",
        severity: "warning",
        collection: "tools",
        itemId: tool.id,
        message: `The tool "${name}" hands over to someone, but no handoff is defined.`,
        fix: `Tool ${tool.id} is a handoff tool but there are no handoffs: add a handoff that says when and to whom.`,
      });
    }
  }

  for (const rule of guardrails) {
    if (rule.type === "action_limit" && rule.tool_ids.length === 0) {
      out.add({
        code: "action_limit_no_tools",
        severity: "warning",
        collection: "guardrails",
        itemId: rule.id,
        message: "An action limit rule doesn't say which tools it limits.",
        fix: `Guardrail ${rule.id} is an action_limit with no tool_ids: list the tools it limits.`,
      });
    }
    if (rule.type === "escalation" && handoffs.length === 0) {
      out.add({
        code: "escalation_no_handoff",
        severity: "warning",
        collection: "guardrails",
        itemId: rule.id,
        message: "An escalation rule exists but there is no handoff to escalate to.",
        fix: `Guardrail ${rule.id} is an escalation rule but there are no handoffs: add a handoff to escalate to.`,
      });
    }
  }

  for (const workflow of workflows) {
    const name = short(workflow.name);
    if (workflow.steps.length === 0) {
      out.add({
        code: "workflow_no_steps",
        severity: "warning",
        collection: "workflows",
        itemId: workflow.id,
        message: `The workflow "${name}" has no steps.`,
        fix: `Workflow ${workflow.id} has no steps: add the steps the agent follows.`,
      });
    }
    if (blank(workflow.when)) {
      out.add({
        code: "workflow_no_when",
        severity: "warning",
        collection: "workflows",
        itemId: workflow.id,
        message: `The workflow "${name}" doesn't say when it starts.`,
        fix: `Workflow ${workflow.id} has no when: describe the situation that starts it.`,
      });
    }
  }

  for (const handoff of handoffs) {
    if (blank(handoff.target_name)) {
      out.add({
        code: "handoff_no_target_name",
        severity: "warning",
        collection: "handoffs",
        itemId: handoff.id,
        message: `The handoff "${short(handoff.name)}" doesn't say who receives it.`,
        fix: `Handoff ${handoff.id} has no target_name: say who or which queue receives it.`,
      });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Shared: placeholder text                                                   */
/* -------------------------------------------------------------------------- */

function checkPlaceholders(kind: BlueprintKind, data: KindBlueprint, out: Collector): void {
  const doc = data as unknown as Record<string, unknown>;

  for (const collection of KIND_COLLECTIONS[kind]) {
    const items = doc[collection];
    if (!Array.isArray(items)) {
      continue;
    }
    for (const item of items) {
      if (typeof item !== "object" || item === null || !hasPlaceholder(item)) {
        continue;
      }
      const record = item as Record<string, unknown>;
      const id = record["id"];
      if (typeof id !== "string") {
        continue;
      }
      const rawName = record["name"];
      const name = typeof rawName === "string" && !blank(rawName) ? short(rawName) : id;
      out.add({
        code: "placeholder_text",
        severity: "warning",
        collection,
        itemId: id,
        message: `"${name}" still has placeholder text.`,
        fix: `${id} in ${collection} contains placeholder text such as TBD, lorem ipsum or [Your Company]: replace it with real wording based on the rest of the blueprint.`,
      });
    }
  }

  for (const field of KIND_OBJECT_FIELDS[kind]) {
    if (hasPlaceholder(doc[field])) {
      out.add({
        code: "placeholder_text",
        severity: "warning",
        collection: null,
        itemId: null,
        subject: field,
        message: `The ${field} section still has placeholder text.`,
        fix: `The ${field} object contains placeholder text such as TBD, lorem ipsum or [Your Company]: replace it with real wording based on the rest of the blueprint.`,
      });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Checks a validated blueprint. Pass `assertEditableBlueprint(raw).data`, so legacy V1 and invalid
 * blueprints are rejected (422) by the same gate chat edits use, before this runs.
 */
export function checkBlueprintHealth(data: KindBlueprint): BlueprintHealthReport {
  const out = new Collector();
  const kind = data.kind as BlueprintKind;

  switch (kind) {
    case "website":
      checkWebsite(data as WebsiteBlueprint, out);
      break;
    case "automation":
      checkAutomation(data as AutomationBlueprint, out);
      break;
    case "agent":
      checkAgent(data as AgentBlueprint, out);
      break;
    case "app":
      checkApp(data as AppBlueprint, out);
      break;
    case "website_app":
      checkWebsite(data as unknown as WebsiteBlueprint, out);
      checkApp(data as unknown as AppBlueprint, out);
      break;
    case "web_platform":
      checkWebsite(data as unknown as WebsiteBlueprint, out);
      checkWebPlatformData(data as WebPlatformBlueprint, out);
      break;
  }
  checkPlaceholders(kind, data, out);

  const errors = out.issues.filter((issue) => issue.severity === "error");
  const warnings = out.issues.filter((issue) => issue.severity === "warning");
  const ordered = [...errors, ...warnings];
  const issues = ordered.slice(0, MAX_REPORTED_ISSUES);

  return {
    kind,
    revision: data.revision,
    issues,
    errors: errors.length,
    warnings: warnings.length,
    total: ordered.length,
    truncated: ordered.length > issues.length,
  };
}

/**
 * Picks the issues one fix run will work on. `wantedIds` (from the person) is only ever used as a
 * filter over the issues the server just found: an id that is not in the current report is ignored,
 * so a client can never smuggle its own text into the AI request.
 */
export function selectFixBatch(report: BlueprintHealthReport, wantedIds?: readonly string[]): HealthIssue[] {
  const pool =
    wantedIds === undefined
      ? report.issues
      : report.issues.filter((issue) => wantedIds.includes(issue.id));
  return pool.slice(0, MAX_FIX_ISSUES);
}

/** The instruction handed to the existing edit pipeline (normalizeInstruction, editBlueprint). */
export function buildFixInstruction(issues: readonly HealthIssue[]): string {
  const header = "Fix only these problems in the blueprint and change nothing else:";
  const footer =
    "Do not invent prices, names, contact details or other facts. Where content is missing, write short neutral wording based on the rest of the blueprint.";

  let body = "";
  let count = 0;
  for (const issue of issues) {
    const line = `\n${count + 1}. ${issue.fix}`;
    if (header.length + body.length + line.length + footer.length + 1 > MAX_FIX_INSTRUCTION_CHARS) {
      break;
    }
    body += line;
    count += 1;
  }
  return `${header}${body}\n${footer}`;
}

/** Short label stored in generation_history.prompt, so the chat history reads "Check & fix: ...". */
export function describeFixForHistory(issues: readonly HealthIssue[]): string {
  const codes = [...new Set(issues.map((issue) => issue.code))];
  const shown = codes.slice(0, 3).join(", ");
  const extra = codes.length - 3;
  const label = `Check & fix: ${issues.length} issue${issues.length === 1 ? "" : "s"} (${shown}${extra > 0 ? ` +${extra} more` : ""})`;
  return label.slice(0, MAX_HISTORY_LABEL_CHARS);
}
