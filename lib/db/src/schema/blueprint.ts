import { z } from "zod/v4";

/**
 * Single source of truth for the blueprint JSON that Synkrave generates,
 * stores (jsonb) and returns to the client.
 *
 * Rules:
 * - Every write to a jsonb blueprint column MUST go through `blueprintSchema.parse`
 *   (or the normalizer that feeds it) first. `$type<Blueprint>()` on the columns
 *   is compile-time only; this schema is the runtime guard.
 * - Unknown keys are stripped, never stored.
 * - Every array is bounded so a bad model response cannot write a giant row.
 * - Bump BLUEPRINT_SCHEMA_VERSION only together with a data migration.
 */

export const BLUEPRINT_SCHEMA_VERSION = 1 as const;

export const BLUEPRINT_LIMITS = {
  maxNameLength: 120,
  maxRouteLength: 200,
  maxTextLength: 2000,
  maxEntities: 50,
  maxFieldsPerEntity: 100,
  maxApis: 200,
  maxPages: 100,
  maxUserFlows: 50,
  maxStepsPerFlow: 50,
} as const;

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const nameText = z.string().trim().min(1).max(BLUEPRINT_LIMITS.maxNameLength);

const bodyText = z.string().trim().max(BLUEPRINT_LIMITS.maxTextLength);

const routeText = z
  .string()
  .trim()
  .min(1)
  .max(BLUEPRINT_LIMITS.maxRouteLength)
  .refine((value) => value.startsWith("/"), {
    message: "Route must start with /",
  });

export const blueprintFieldSchema = z.object({
  name: nameText,
  type: nameText,
  required: z.boolean().default(true),
});

export const blueprintEntitySchema = z.object({
  name: nameText,
  fields: z
    .array(blueprintFieldSchema)
    .max(BLUEPRINT_LIMITS.maxFieldsPerEntity)
    .default([]),
});

export const blueprintApiSchema = z.object({
  method: z.string().trim().toUpperCase().pipe(z.enum(HTTP_METHODS)),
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
  steps: z
    .array(z.string().trim().min(1).max(BLUEPRINT_LIMITS.maxTextLength))
    .max(BLUEPRINT_LIMITS.maxStepsPerFlow)
    .default([]),
});

export const blueprintSchema = z.object({
  schema_version: z.literal(BLUEPRINT_SCHEMA_VERSION).default(BLUEPRINT_SCHEMA_VERSION),
  app_name: nameText,
  entities: z.array(blueprintEntitySchema).max(BLUEPRINT_LIMITS.maxEntities).default([]),
  apis: z.array(blueprintApiSchema).max(BLUEPRINT_LIMITS.maxApis).default([]),
  pages: z.array(blueprintPageSchema).max(BLUEPRINT_LIMITS.maxPages).default([]),
  user_flows: z
    .array(blueprintUserFlowSchema)
    .max(BLUEPRINT_LIMITS.maxUserFlows)
    .default([]),
});

export type BlueprintField = z.infer<typeof blueprintFieldSchema>;
export type BlueprintEntity = z.infer<typeof blueprintEntitySchema>;
export type BlueprintApi = z.infer<typeof blueprintApiSchema>;
export type BlueprintPage = z.infer<typeof blueprintPageSchema>;
export type BlueprintUserFlow = z.infer<typeof blueprintUserFlowSchema>;
export type Blueprint = z.infer<typeof blueprintSchema>;
