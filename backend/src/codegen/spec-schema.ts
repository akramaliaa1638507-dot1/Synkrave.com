import { z } from "zod/v4";
import { BLUEPRINT_KINDS, idSchema, nameText, type BlueprintKind } from "../db/schema/blueprint-common";

/**
 * The short build spec (phase 9). What Mode A makes quietly from a person's description before it
 * builds anything: pages or screens, data types and key features. It is NOT the full blueprint.
 *
 * It is platform neutral on purpose. It never says "Next.js" or "Expo". The word "view" covers a
 * website page and a mobile screen alike, so the same spec feeds every generator (phases 11 to 14).
 * It reuses the building blocks of the blueprint schemas (id prefixes, text limits) and the same
 * tool-calling pattern as lib/kind-tools.ts. It does not touch the blueprint tables or schemas.
 *
 * The model fills in the model schema. The server adds spec_version, kind and data_mode, so the
 * model can never set them.
 */

export const BUILD_SPEC_VERSION = 1;

export { BLUEPRINT_KINDS };
export type BuildSpecKind = BlueprintKind;

/** What a generator builds. website_app is two targets from one spec. */
export const BUILD_TARGETS = ["web", "expo", "agent", "automation"] as const;
export type BuildTarget = (typeof BUILD_TARGETS)[number];

export function buildTargetsForKind(kind: BuildSpecKind): BuildTarget[] {
  switch (kind) {
    case "website":
    case "web_platform":
      return ["web"];
    case "app":
      return ["expo"];
    case "website_app":
      return ["web", "expo"];
    case "agent":
      return ["agent"];
    case "automation":
      return ["automation"];
  }
}

/**
 * Version 1 limit (open decision 5 in the brief, owner chooses before phase 10): generated apps
 * use sample data only, with no real database. Every spec says so, and so must every screen.
 */
export const DATA_MODE_SAMPLE = "sample_data" as const;

export const SPEC_LIMITS = {
  maxViews: 12,
  maxDataTypes: 8,
  maxFields: 10,
  maxFeatures: 12,
  maxTools: 8,
  maxGuardrails: 8,
  maxTriggers: 4,
  maxSteps: 12,
  /** A spec is meant to be short. Longer than this is refused. */
  maxJsonChars: 12_000,
} as const;

const FIELD_TYPES = ["text", "long_text", "number", "boolean", "date", "image", "choice"] as const;

const shortLine = (max: number) => z.string().trim().min(1).max(max);

const viewSchema = z.strictObject({
  id: idSchema("view"),
  title: nameText,
  purpose: shortLine(200),
  elements: z.array(shortLine(80)).max(8),
});

const fieldSchema = z.strictObject({
  name: shortLine(40),
  type: z.enum(FIELD_TYPES),
});

const dataTypeSchema = z.strictObject({
  id: idSchema("data"),
  name: nameText,
  fields: z.array(fieldSchema).min(1).max(SPEC_LIMITS.maxFields),
  sample_rows: z.number().int().min(0).max(5),
});

const featureSchema = z.strictObject({
  id: idSchema("feat"),
  title: nameText,
  description: shortLine(200),
  view_ids: z.array(idSchema("view")).max(6),
});

const styleSchema = z.strictObject({
  mood: shortLine(80),
  primary_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "primary_color must look like #1a2b3c")
    .optional(),
});

const accountsSchema = z.strictObject({
  needs_login: z.boolean(),
});

const agentSchema = z.strictObject({
  role: shortLine(200),
  tools: z
    .array(
      z.strictObject({
        id: idSchema("tool"),
        name: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, "tool name must be snake_case"),
        description: shortLine(200),
        inputs: z.array(shortLine(40)).max(6),
      }),
    )
    .max(SPEC_LIMITS.maxTools),
  guardrails: z.array(shortLine(160)).min(1).max(SPEC_LIMITS.maxGuardrails),
  /** Phase 51: only when the person asks for a team. */
  workers: z
    .array(z.strictObject({ name: shortLine(40), job: shortLine(200) }))
    .max(3)
    .optional(),
});

const automationSchema = z.strictObject({
  triggers: z
    .array(
      z.strictObject({
        id: idSchema("trg"),
        type: z.enum(["webhook", "schedule", "event"]),
        description: shortLine(160),
        schedule: z.string().trim().min(1).max(60).optional(),
      }),
    )
    .min(1)
    .max(SPEC_LIMITS.maxTriggers),
  steps: z
    .array(
      z.strictObject({
        id: idSchema("step"),
        title: nameText,
        action: shortLine(160),
        connector: z.string().trim().min(1).max(60).optional(),
      }),
    )
    .min(1)
    .max(SPEC_LIMITS.maxSteps),
});

function coreShape(minViews: number) {
  return {
    app_name: nameText,
    summary: shortLine(300),
    views: z.array(viewSchema).min(minViews).max(SPEC_LIMITS.maxViews),
    data_types: z.array(dataTypeSchema).max(SPEC_LIMITS.maxDataTypes),
    features: z.array(featureSchema).min(1).max(SPEC_LIMITS.maxFeatures),
    style: styleSchema,
    accounts: accountsSchema,
  };
}

const webOrAppSchema = z.strictObject(coreShape(1));
const agentSpecSchema = z.strictObject({ ...coreShape(0), agent: agentSchema });
const automationSpecSchema = z.strictObject({ ...coreShape(0), automation: automationSchema });

export type BuildSpecBody = z.infer<typeof webOrAppSchema> | z.infer<typeof agentSpecSchema> | z.infer<typeof automationSpecSchema>;

/** The schema the model fills in (becomes the tool's input_schema). */
export function specModelSchemaFor(kind: BuildSpecKind): z.ZodType<BuildSpecBody> {
  if (kind === "agent") return agentSpecSchema;
  if (kind === "automation") return automationSpecSchema;
  return webOrAppSchema;
}

export type StoredBuildSpec = BuildSpecBody & {
  spec_version: typeof BUILD_SPEC_VERSION;
  kind: BuildSpecKind;
  data_mode: typeof DATA_MODE_SAMPLE;
};

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  return [...dupes];
}

/** Rules a plain schema cannot say: unique ids, references that resolve, a short spec. */
export function checkSpecIntegrity(body: BuildSpecBody): string[] {
  const problems: string[] = [];
  const collections: Array<[string, readonly string[]]> = [
    ["views", body.views.map((v) => v.id)],
    ["data_types", body.data_types.map((d) => d.id)],
    ["features", body.features.map((f) => f.id)],
  ];
  if ("agent" in body) collections.push(["agent.tools", body.agent.tools.map((t) => t.id)]);
  if ("automation" in body) {
    collections.push(["automation.triggers", body.automation.triggers.map((t) => t.id)]);
    collections.push(["automation.steps", body.automation.steps.map((s) => s.id)]);
  }
  for (const [name, ids] of collections) {
    for (const dupe of duplicates(ids)) problems.push(`${name}: duplicate id ${dupe}`);
  }

  const viewIds = new Set(body.views.map((v) => v.id));
  for (const feature of body.features) {
    for (const viewId of feature.view_ids) {
      if (!viewIds.has(viewId)) problems.push(`feature ${feature.id} points at unknown view ${viewId}`);
    }
  }
  if ("automation" in body) {
    for (const trigger of body.automation.triggers) {
      if (trigger.type === "schedule" && trigger.schedule === undefined) {
        problems.push(`trigger ${trigger.id} is a schedule but has no schedule text`);
      }
    }
  }
  if (JSON.stringify(body).length > SPEC_LIMITS.maxJsonChars) {
    problems.push(`the spec is longer than ${SPEC_LIMITS.maxJsonChars} characters`);
  }
  return problems;
}

export type SpecValidation = { success: true; spec: StoredBuildSpec; issues: [] } | { success: false; spec: null; issues: string[] };

/** Validates what the model returned, then adds the server owned fields. */
export function validateBuildSpec(kind: BuildSpecKind, modelInput: unknown): SpecValidation {
  const parsed = specModelSchemaFor(kind).safeParse(modelInput);
  if (!parsed.success) {
    return {
      success: false,
      spec: null,
      issues: parsed.error.issues.slice(0, 10).map((i) => `${i.path.map(String).join(".")}: ${i.message}`),
    };
  }
  const problems = checkSpecIntegrity(parsed.data);
  if (problems.length > 0) {
    return { success: false, spec: null, issues: problems.slice(0, 10) };
  }
  return {
    success: true,
    issues: [],
    spec: { ...parsed.data, spec_version: BUILD_SPEC_VERSION, kind, data_mode: DATA_MODE_SAMPLE },
  };
}
