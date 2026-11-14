import { FREE_TEMPLATE_ID, type MembershipTier } from "../db/schema";
import { tierAtLeast } from "./plans";
import { AGENT_TEMPLATES } from "./template-data/agent-templates";
import { APP_TEMPLATES } from "./template-data/app-templates";
import { AUTOMATION_TEMPLATES } from "./template-data/automation-templates";
import { WEB_PLATFORM_TEMPLATES } from "./template-data/web-platform-templates";
import { WEBSITE_APP_TEMPLATES } from "./template-data/website-app-templates";
import { WEBSITE_TEMPLATES } from "./template-data/website-templates";
import {
  MAX_CUSTOM_PROMPT_CHARS,
  TEMPLATE_CATEGORIES,
  TEMPLATE_DOMAINS,
  type PromptMode,
  type TemplateCategory,
  type TemplateDefinition,
  type TemplateDomain,
} from "./template-types";

/**
 * Template registry. This is the only place templates are looked up and checked.
 * The templates themselves are written per category in config/template-data/, and the
 * shared types live in config/template-types.ts.
 *
 * Rules the backend enforces from this file:
 * - The client sends a template id, never a prompt, for `fixed` templates. The prompt
 *   comes from the registry. This is what stops a free account from running arbitrary
 *   text through a fixed template's slot.
 * - `freeform` templates (one per category) accept the person's own text.
 * - `minTier` exists on every template but is currently "free" on all of them. What differs
 *   by tier is how many runs an account gets (config/plans.ts, lib/generationQuota.ts,
 *   lib/tokenWallet.ts, and a single-lifetime-run unique index for free). The
 *   "requires_upgrade" branch and the frontend lock UI still work and will light up again
 *   if any template's minTier is raised above "free".
 * - `category` says which kind of blueprint a template produces (website, automation,
 *   agent, app, website_app, web_platform). Tags use lowercase kebab-case terms so they can drive search and filters.
 */

export { MAX_CUSTOM_PROMPT_CHARS, TEMPLATE_CATEGORIES, TEMPLATE_DOMAINS };
export type { PromptMode, TemplateCategory, TemplateDefinition, TemplateDomain };

export const TEMPLATES: readonly TemplateDefinition[] = [
  ...WEBSITE_TEMPLATES,
  ...AUTOMATION_TEMPLATES,
  ...AGENT_TEMPLATES,
  ...APP_TEMPLATES,
  ...WEBSITE_APP_TEMPLATES,
  ...WEB_PLATFORM_TEMPLATES,
];

/* -------------------------------------------------------------------------- */
/* Load-time invariants: a broken registry must fail at boot, not in production */
/* -------------------------------------------------------------------------- */

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TAG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function assertRegistry(templates: readonly TemplateDefinition[]): void {
  const domainIds = new Set<string>(TEMPLATE_DOMAINS.map((domain) => domain.id));
  const categoryIds = new Set<string>(TEMPLATE_CATEGORIES.map((category) => category.id));
  const seen = new Set<string>();

  for (const template of templates) {
    if (!ID_PATTERN.test(template.id)) {
      throw new Error(`Template registry: invalid id "${template.id}"`);
    }
    if (seen.has(template.id)) {
      throw new Error(`Template registry: duplicate id "${template.id}"`);
    }
    seen.add(template.id);

    if (!domainIds.has(template.domain)) {
      throw new Error(`Template registry: "${template.id}" has an unknown domain`);
    }
    if (!categoryIds.has(template.category)) {
      throw new Error(`Template registry: "${template.id}" has an unknown category`);
    }
    if (template.tags.length < 1 || template.tags.length > 6) {
      throw new Error(`Template registry: "${template.id}" must have between 1 and 6 tags`);
    }
    if (new Set(template.tags).size !== template.tags.length || !template.tags.every((tag) => TAG_PATTERN.test(tag))) {
      throw new Error(`Template registry: "${template.id}" has an invalid or duplicate tag`);
    }
    if (template.promptMode === "fixed" && template.prompt.trim() === "") {
      throw new Error(`Template registry: fixed template "${template.id}" needs a prompt`);
    }
    if (template.promptMode === "freeform" && template.prompt !== "") {
      throw new Error(`Template registry: freeform template "${template.id}" must have an empty prompt`);
    }
  }

  // Every category needs at least one ready-made template and exactly one freeform one,
  // so the "describe your own" card always has a single, unambiguous target per category.
  for (const category of TEMPLATE_CATEGORIES) {
    const inCategory = templates.filter((template) => template.category === category.id);
    const freeform = inCategory.filter((template) => template.promptMode === "freeform");
    if (inCategory.length - freeform.length < 1) {
      throw new Error(`Template registry: category "${category.id}" has no fixed template`);
    }
    if (freeform.length !== 1) {
      throw new Error(`Template registry: category "${category.id}" must have exactly one freeform template`);
    }
  }

  // The free tier is limited to one lifetime run (database unique index), not to a
  // specific template. FREE_TEMPLATE_ID must still exist because db/schema/index.ts and
  // historical generation_history rows reference it.
  const defaultTemplate = templates.find((template) => template.id === FREE_TEMPLATE_ID);
  if (defaultTemplate === undefined) {
    throw new Error(`Template registry: FREE_TEMPLATE_ID "${FREE_TEMPLATE_ID}" must exist as a template`);
  }
}

assertRegistry(TEMPLATES);

const TEMPLATE_BY_ID: ReadonlyMap<string, TemplateDefinition> = new Map(
  TEMPLATES.map((template) => [template.id, template]),
);

/* -------------------------------------------------------------------------- */
/* Lookups and access rules                                                   */
/* -------------------------------------------------------------------------- */

export function getTemplate(id: unknown): TemplateDefinition | undefined {
  return typeof id === "string" ? TEMPLATE_BY_ID.get(id) : undefined;
}

export type TemplateAccess =
  | { allowed: true; template: TemplateDefinition }
  | { allowed: false; reason: "unknown_template" }
  | {
      allowed: false;
      reason: "requires_upgrade";
      template: TemplateDefinition;
      requiredTier: MembershipTier;
    };

/** The only function that decides whether a tier may run a template. */
export function checkTemplateAccess(templateId: unknown, tier: MembershipTier): TemplateAccess {
  const template = getTemplate(templateId);
  if (template === undefined) {
    return { allowed: false, reason: "unknown_template" };
  }
  if (!tierAtLeast(tier, template.minTier)) {
    return { allowed: false, reason: "requires_upgrade", template, requiredTier: template.minTier };
  }
  return { allowed: true, template };
}

export type PromptResolution =
  | { ok: true; prompt: string }
  | { ok: false; reason: "prompt_required" | "prompt_too_long" };

// NUL and other control characters (tab, line feed and carriage return are kept).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// Valid surrogate pairs first, then any lone surrogate. Postgres rejects lone surrogates.
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;

/**
 * Accepts the person's text either as a plain string or as `{ userPrompt: string }`.
 * The generate route passes the object form. Before this helper existed, that object was
 * rejected as "not a string", so freeform templates could never run.
 */
function readUserText(input: unknown): unknown {
  if (typeof input === "object" && input !== null && "userPrompt" in input) {
    return (input as { userPrompt?: unknown }).userPrompt;
  }
  return input;
}

/**
 * Decides the prompt that goes to the model.
 * Fixed templates ignore whatever the client sent. Freeform templates use the cleaned client text.
 */
export function resolvePrompt(template: TemplateDefinition, userPrompt: unknown): PromptResolution {
  if (template.promptMode === "fixed") {
    return { ok: true, prompt: template.prompt };
  }

  const text = readUserText(userPrompt);
  if (typeof text !== "string") {
    return { ok: false, reason: "prompt_required" };
  }

  const cleaned = text
    .replace(SURROGATES, (match) => (match.length === 2 ? match : ""))
    .replace(CONTROL_CHARS, "")
    .trim();

  if (cleaned === "") {
    return { ok: false, reason: "prompt_required" };
  }
  if (cleaned.length > MAX_CUSTOM_PROMPT_CHARS) {
    return { ok: false, reason: "prompt_too_long" };
  }
  return { ok: true, prompt: cleaned };
}

/* -------------------------------------------------------------------------- */
/* Client-facing projection                                                   */
/* -------------------------------------------------------------------------- */

export interface PublicTemplate {
  id: string;
  title: string;
  summary: string;
  category: TemplateCategory;
  domain: TemplateDomain;
  tags: readonly string[];
  minTier: MembershipTier;
  promptMode: PromptMode;
  icon: string;
  locked: boolean;
}

/** Everything the client needs to draw the catalog. The seed prompt is never included. */
export function listPublicTemplates(tier: MembershipTier): PublicTemplate[] {
  return TEMPLATES.map((template) => ({
    id: template.id,
    title: template.title,
    summary: template.summary,
    category: template.category,
    domain: template.domain,
    tags: [...template.tags],
    minTier: template.minTier,
    promptMode: template.promptMode,
    icon: template.icon,
    locked: !tierAtLeast(tier, template.minTier),
  }));
}
