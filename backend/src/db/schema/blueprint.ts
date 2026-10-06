import { z } from "zod/v4";

/**
 * The ORIGINAL (v1) website blueprint: entities, APIs, pages, user flows.
 *
 * This file is frozen on purpose. It has no `kind` field, and every blueprint stored before the
 * category redesign is this shape. normalize.ts, validation.ts and the legacy generation path
 * are written against it. A stored value with no `kind` is a v1 website blueprint.
 *
 * The three category blueprints (schema_version 2, with `kind`) live in their own files and are
 * the only definition of those shapes:
 *
 *   blueprint-common.ts      shared limits, id helpers, integrity helpers, BLUEPRINT_KINDS
 *   website-blueprint.ts     kind "website"
 *   automation-blueprint.ts  kind "automation"
 *   agent-blueprint.ts       kind "agent"
 *   blueprint-kinds.ts       dispatch by kind (validateKindBlueprint, blueprintKindOf)
 *
 * Both generations satisfy the database CHECK (blueprintShapeCheck in index.ts), which only
 * requires `app_name` and `schema_version`, so either can be stored in the same jsonb columns.
 *
 * Do not add category shapes back here. A second definition of the same export name is a
 * compile error once index.ts re-exports both files.
 */

/** Stored in every blueprint as `schema_version`. Bump only when old rows can no longer satisfy the shape. */
export const BLUEPRINT_SCHEMA_VERSION = 1;

export const BLUEPRINT_LIMITS = {
  maxNameLength: 80,
  maxTextLength: 500,
  maxRouteLength: 200,
  maxEntities: 40,
  maxFieldsPerEntity: 60,
  maxApis: 120,
  maxPages: 40,
  maxUserFlows: 20,
  maxStepsPerFlow: 30,
} as const;

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const nameText = z.string().trim().min(1).max(BLUEPRINT_LIMITS.maxNameLength);
const bodyText = z.string().max(BLUEPRINT_LIMITS.maxTextLength);
const routeText = z.string().min(1).max(BLUEPRINT_LIMITS.maxRouteLength);
const stepText = z.string().min(1).max(BLUEPRINT_LIMITS.maxTextLength);

/* -------------------------------------------------------------------------- */
/* Kind 1: website blueprint (the original shape, unchanged)                  */
/* -------------------------------------------------------------------------- */

export const blueprintFieldSchema = z.object({
  name: nameText,
  type: nameText,
  required: z.boolean().default(true),
});

export const blueprintEntitySchema = z.object({
  name: nameText,
  fields: z.array(blueprintFieldSchema).max(BLUEPRINT_LIMITS.maxFieldsPerEntity).default([]),
});

export const blueprintApiSchema = z.object({
  method: z.enum(HTTP_METHODS),
  route: routeText,
  description: bodyText.default(""),
});

export const blueprintPageSchema = z.object({
  name: nameText,
  route: routeText.optional(),
  description: bodyText.default(""),
});

export const blueprintUserFlowSchema = z.object({
  name: nameText,
  steps: z.array(stepText).max(BLUEPRINT_LIMITS.maxStepsPerFlow).default([]),
});

export const blueprintSchema = z.object({
  schema_version: z.number().int().positive().default(BLUEPRINT_SCHEMA_VERSION),
  app_name: nameText,
  entities: z.array(blueprintEntitySchema).max(BLUEPRINT_LIMITS.maxEntities).default([]),
  apis: z.array(blueprintApiSchema).max(BLUEPRINT_LIMITS.maxApis).default([]),
  pages: z.array(blueprintPageSchema).max(BLUEPRINT_LIMITS.maxPages).default([]),
  user_flows: z.array(blueprintUserFlowSchema).max(BLUEPRINT_LIMITS.maxUserFlows).default([]),
});

export type Blueprint = z.infer<typeof blueprintSchema>;
export type BlueprintField = z.infer<typeof blueprintFieldSchema>;
export type BlueprintEntity = z.infer<typeof blueprintEntitySchema>;
export type BlueprintApi = z.infer<typeof blueprintApiSchema>;
export type BlueprintPage = z.infer<typeof blueprintPageSchema>;
export type BlueprintUserFlow = z.infer<typeof blueprintUserFlowSchema>;
