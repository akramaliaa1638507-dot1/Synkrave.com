import { z } from "zod/v4";

/**
 * Shared building blocks for the category blueprints (website, automation, agent, app, website_app, web_platform).
 *
 * Design rules every category follows, so the Phase 3 chat editor can treat them alike:
 * 1. Every addressable item has a stable `id` with a collection prefix (`page_home`,
 *    `step_send_email`, `tool_lookup_order`). Ids are immutable. Edits address items by id,
 *    never by array index, so one edit cannot shift the target of the next.
 * 2. Collections are flat. Items point at each other by id (`page_id`, `next`, `tool_id`)
 *    instead of nesting, so one item can be patched without rewriting its parent.
 * 3. Order is array order. Moving an item is a patch op, not a renumbering job.
 * 4. Every reference is checked at validation time. A broken reference fails the whole
 *    document, so a patch that deletes something still in use is rejected as a unit.
 *
 * Documents keep `app_name` and `schema_version` at the top level on purpose. The existing
 * jsonb CHECK constraints (blueprintShapeCheck in schema/index.ts) require exactly those two
 * keys, so these documents fit the current columns without a migration.
 */

export const BLUEPRINT_KINDS = ["website", "automation", "agent", "app", "website_app", "web_platform"] as const;
export type BlueprintKind = (typeof BLUEPRINT_KINDS)[number];

/** Version 1 is the legacy data-model blueprint (no `kind`). Category blueprints start at 2. */
export const BLUEPRINT_V2_SCHEMA_VERSION = 2;

export const KIND_LIMITS = {
  maxNameLength: 80,
  maxLabelLength: 120,
  maxTextLength: 500,
  maxLongTextLength: 2000,
  maxPathLength: 200,
  maxIdLength: 48,
  maxNestedItems: 30,
  maxKeyValuePairs: 20,
} as const;

export const nameText = z.string().trim().min(1).max(KIND_LIMITS.maxNameLength);
export const labelText = z.string().trim().min(1).max(KIND_LIMITS.maxLabelLength);
export const bodyText = z.string().max(KIND_LIMITS.maxTextLength);
export const longText = z.string().max(KIND_LIMITS.maxLongTextLength);

/** An id such as `page_home`. The prefix ties the id to its collection. */
export function idSchema(prefix: string) {
  return z
    .string()
    .max(KIND_LIMITS.maxIdLength)
    .regex(new RegExp(`^${prefix}_[a-z0-9]+(_[a-z0-9]+)*$`), `id must look like ${prefix}_some_name`);
}

/** A reference that may be left empty ("" means none). Resolution is checked by the integrity rules. */
export const optionalRef = z.string().max(KIND_LIMITS.maxIdLength).default("");

/** Free-form settings as pairs. Pairs, not objects, so each one validates and patches cleanly. */
export const keyValueSchema = z.object({
  key: z.string().trim().min(1).max(60),
  value: z.string().max(KIND_LIMITS.maxTextLength),
});

/** Fields every category blueprint has. `revision` is the optimistic-lock counter patches use. */
export const blueprintBaseShape = {
  schema_version: z.number().int().min(BLUEPRINT_V2_SCHEMA_VERSION).default(BLUEPRINT_V2_SCHEMA_VERSION),
  app_name: nameText,
  summary: bodyText.default(""),
  revision: z.number().int().positive().default(1),
};

/* -------------------------------------------------------------------------- */
/* Integrity helpers (pure, shared by the schemas, the patch applier and lint) */
/* -------------------------------------------------------------------------- */

export interface IntegrityIssue {
  path: (string | number)[];
  message: string;
}

type IssueSink = {
  addIssue(issue: { code: "custom"; message: string; path: (string | number)[] }): void;
};

export function addIntegrityIssues(ctx: IssueSink, issues: readonly IntegrityIssue[]): void {
  for (const issue of issues) {
    ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
  }
}

export function duplicateIdIssues(collection: string, items: ReadonlyArray<{ id?: string }>): IntegrityIssue[] {
  const seen = new Set<string>();
  const issues: IntegrityIssue[] = [];
  items.forEach((item, index) => {
    const id = item.id ?? "";
    if (seen.has(id)) {
      issues.push({ path: [collection, index, "id"], message: `duplicate id "${id}"` });
    }
    seen.add(id);
  });
  return issues;
}

export function idSet(items: ReadonlyArray<{ id?: string }>): Set<string> {
  return new Set(items.map((item) => item.id ?? ""));
}

/** Empty `ref` is skipped here. Callers that require a value enforce that in the schema. */
export function unknownRefIssues(
  path: (string | number)[],
  ref: string,
  valid: ReadonlySet<string>,
  what: string,
): IntegrityIssue[] {
  if (ref === "" || valid.has(ref)) {
    return [];
  }
  return [{ path, message: `${what} "${ref.slice(0, KIND_LIMITS.maxIdLength)}" does not exist` }];
}
