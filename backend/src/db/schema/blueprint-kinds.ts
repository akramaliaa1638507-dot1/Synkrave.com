import { z } from "zod/v4";
import { blueprintSchema, type Blueprint } from "./blueprint";
import {
  APP_COLLECTIONS,
  APP_OBJECT_FIELDS,
  appBlueprintSchema,
  type AppBlueprint,
} from "./app-blueprint";
import { BLUEPRINT_KINDS, type BlueprintKind } from "./blueprint-common";
import {
  AGENT_COLLECTIONS,
  AGENT_OBJECT_FIELDS,
  agentBlueprintSchema,
  type AgentBlueprint,
} from "./agent-blueprint";
import {
  AUTOMATION_COLLECTIONS,
  AUTOMATION_OBJECT_FIELDS,
  automationBlueprintSchema,
  type AutomationBlueprint,
} from "./automation-blueprint";
import {
  WEBSITE_COLLECTIONS,
  WEBSITE_OBJECT_FIELDS,
  websiteBlueprintSchema,
  type WebsiteBlueprint,
} from "./website-blueprint";
import {
  WEBSITE_APP_COLLECTIONS,
  WEBSITE_APP_OBJECT_FIELDS,
  websiteAppBlueprintSchema,
  type WebsiteAppBlueprint,
} from "./website-app-blueprint";
import {
  WEB_PLATFORM_COLLECTIONS,
  WEB_PLATFORM_OBJECT_FIELDS,
  webPlatformBlueprintSchema,
  type WebPlatformBlueprint,
} from "./web-platform-blueprint";
import { formatIssuePath, isJsonObject, type BlueprintValidationIssue } from "./validation";

/**
 * One place that knows every category. Everything generic (validation by kind, the patch
 * applier, later the generation pipeline and the catalog) goes through here, so adding a
 * fourth category later means adding one entry to each table below.
 *
 * Deliberately not a zod discriminatedUnion: each schema carries cross-reference checks, and
 * dispatching on `kind` by hand keeps error messages pointing at the right category.
 */

export type KindBlueprint =
  | WebsiteBlueprint
  | AutomationBlueprint
  | AgentBlueprint
  | AppBlueprint
  | WebsiteAppBlueprint
  | WebPlatformBlueprint;

const KIND_SCHEMAS: Record<BlueprintKind, z.ZodType> = {
  website: websiteBlueprintSchema,
  automation: automationBlueprintSchema,
  agent: agentBlueprintSchema,
  app: appBlueprintSchema,
  website_app: websiteAppBlueprintSchema,
  web_platform: webPlatformBlueprintSchema,
};

/** Top-level arrays whose items have ids. These are what patch ops add, update, remove and move. */
export const KIND_COLLECTIONS: Record<BlueprintKind, readonly string[]> = {
  website: WEBSITE_COLLECTIONS,
  automation: AUTOMATION_COLLECTIONS,
  agent: AGENT_COLLECTIONS,
  app: APP_COLLECTIONS,
  website_app: WEBSITE_APP_COLLECTIONS,
  web_platform: WEB_PLATFORM_COLLECTIONS,
};

/** Singleton objects whose fields can be set one at a time. */
export const KIND_OBJECT_FIELDS: Record<BlueprintKind, readonly string[]> = {
  website: WEBSITE_OBJECT_FIELDS,
  automation: AUTOMATION_OBJECT_FIELDS,
  agent: AGENT_OBJECT_FIELDS,
  app: APP_OBJECT_FIELDS,
  website_app: WEBSITE_APP_OBJECT_FIELDS,
  web_platform: WEB_PLATFORM_OBJECT_FIELDS,
};

/** Scalar fields every category has at the top level that a patch may set. */
export const KIND_ROOT_FIELDS = ["app_name", "summary"] as const;

const MAX_REPORTED_ISSUES = 20;

export function blueprintKindOf(input: unknown): BlueprintKind | null {
  if (!isJsonObject(input)) {
    return null;
  }
  const kind = input.kind;
  return typeof kind === "string" && (BLUEPRINT_KINDS as readonly string[]).includes(kind)
    ? (kind as BlueprintKind)
    : null;
}

/**
 * Flat on purpose. The project compiles with strict off, where a success/failure union does not
 * narrow (validation.ts works around the same thing). Check `success`, then read `data` and `kind`.
 * `issues` is empty on success.
 */
export interface KindValidationResult {
  success: boolean;
  kind: BlueprintKind | null;
  data: KindBlueprint | null;
  issues: BlueprintValidationIssue[];
}

/** Validates a category blueprint. Unknown keys are stripped and defaults applied, like the legacy validator. */
export function validateKindBlueprint(input: unknown): KindValidationResult {
  const kind = blueprintKindOf(input);
  if (kind === null) {
    return {
      success: false,
      kind: null,
      data: null,
      issues: [{ path: "kind", message: `kind must be one of: ${BLUEPRINT_KINDS.join(", ")}` }],
    };
  }

  const result = KIND_SCHEMAS[kind].safeParse(input);
  if (result.success) {
    return { success: true, kind, data: result.data as KindBlueprint, issues: [] };
  }

  const all = result.error.issues;
  const issues = all.slice(0, MAX_REPORTED_ISSUES).map((issue) => ({
    path: formatIssuePath(issue.path),
    message: issue.message,
  }));
  if (all.length > MAX_REPORTED_ISSUES) {
    issues.push({ path: "(root)", message: `${all.length - MAX_REPORTED_ISSUES} more issues omitted` });
  }
  return { success: false, kind, data: null, issues };
}

/**
 * Anything that can sit in a stored blueprint column: a v1 website blueprint (no `kind`, every
 * row written before the category redesign) or a v2 category blueprint.
 */
export type StoredBlueprint = Blueprint | KindBlueprint;

/**
 * Validates a value for a stored blueprint column. A missing `kind` means a legacy v1 website
 * blueprint, so it is checked against the original schema and not rejected.
 */
export const storedBlueprintSchema = z.custom<StoredBlueprint>((value) => {
  const kind = blueprintKindOf(value);
  return kind === null ? blueprintSchema.safeParse(value).success : KIND_SCHEMAS[kind].safeParse(value).success;
}, "Not a valid blueprint.");

function countOf(doc: Record<string, unknown>, key: string): number {
  const value = doc[key];
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Whether a validated blueprint has enough in it to be worth showing: schema-valid is not the same
 * as useful, because every collection defaults to []. The client shows "no usable blueprint"
 * instead of an empty success when this is false. Legacy v1 blueprints keep their old rule
 * (at least one entity).
 */
export function isUsableBlueprint(blueprint: StoredBlueprint): boolean {
  const doc = blueprint as unknown as Record<string, unknown>;
  switch (blueprintKindOf(doc)) {
    case null:
      return countOf(doc, "entities") > 0;
    case "website":
      return countOf(doc, "pages") > 0 && countOf(doc, "sections") > 0;
    case "automation":
      return countOf(doc, "triggers") > 0 && countOf(doc, "steps") > 0;
    case "app":
      return countOf(doc, "screens") > 0 && countOf(doc, "blocks") > 0;
    case "website_app":
      return (
        countOf(doc, "pages") > 0 &&
        countOf(doc, "sections") > 0 &&
        countOf(doc, "screens") > 0 &&
        countOf(doc, "blocks") > 0
      );
    case "web_platform":
      return countOf(doc, "pages") > 0 && countOf(doc, "sections") > 0 && countOf(doc, "models") > 0;
    case "agent": {
      const profile = doc.profile as { role?: unknown } | undefined;
      const hasRole = typeof profile?.role === "string" && profile.role.trim() !== "";
      return hasRole && countOf(doc, "guardrails") > 0;
    }
  }
}
