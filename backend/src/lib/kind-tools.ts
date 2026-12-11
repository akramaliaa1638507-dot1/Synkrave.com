import { z } from "zod/v4";
import { BLUEPRINT_KINDS, BLUEPRINT_V2_SCHEMA_VERSION, type BlueprintKind } from "../db/schema/blueprint-common";
import { agentBlueprintSchema } from "../db/schema/agent-blueprint";
import { appBlueprintSchema } from "../db/schema/app-blueprint";
import { automationBlueprintSchema } from "../db/schema/automation-blueprint";
import { KIND_COLLECTIONS } from "../db/schema/blueprint-kinds";
import { websiteAppBlueprintSchema } from "../db/schema/website-app-blueprint";
import { webPlatformBlueprintSchema } from "../db/schema/web-platform-blueprint";
import { websiteBlueprintSchema } from "../db/schema/website-blueprint";
import { KIND_SYSTEM_PROMPTS, KIND_TOOL_NAMES } from "./kind-prompts";

/**
 * Tool definitions for the blueprint kinds.
 *
 * The tool's input_schema is derived from the zod schema in db/schema, not copied by hand,
 * so the schema the model fills in cannot drift from the schema we validate against. (The
 * legacy lib/blueprintPrompt.ts mirrors by hand. These do not.)
 *
 * What the model is not allowed to set: kind, schema_version and revision. Those are removed
 * from the tool schema and added back by withServerFields.
 *
 * Building is lazy and memoised. Call assertKindGenerationReady() once at server boot so a
 * schema, prompt or registry mismatch stops the deploy instead of failing a user's run.
 */

type JsonSchema = Record<string, unknown>;

export interface KindTool {
  name: string;
  description: string;
  input_schema: { type: "object"; [key: string]: unknown };
}

export interface KindGeneration {
  kind: BlueprintKind;
  toolName: string;
  systemPrompt: string;
  tool: KindTool;
}

const SERVER_OWNED_FIELDS: readonly string[] = ["kind", "schema_version", "revision"];

/** Top-level fields the model must always provide, so an empty collection is a decision, not an omission. */
const REQUIRED_TOP_LEVEL: Record<BlueprintKind, readonly string[]> = {
  website: ["app_name", "pages", "sections"],
  automation: ["app_name", "triggers", "steps"],
  agent: ["app_name", "profile", "tools", "guardrails"],
  app: ["app_name", "screens", "blocks"],
  website_app: ["app_name", "pages", "sections", "screens", "blocks"],
  web_platform: ["app_name", "pages", "sections", "models", "endpoints"],
};

const TOOL_DESCRIPTIONS: Record<BlueprintKind, string> = {
  website:
    "Emit the finished website blueprint. Call this exactly once, after choosing every id and checking that every page reference exists.",
  automation:
    "Emit the finished automation blueprint. Call this exactly once, after choosing every id and checking that every step reference exists and every step is reachable.",
  agent:
    "Emit the finished AI agent blueprint. Call this exactly once, after choosing every id and checking that every tool reference exists.",
  app:
    "Emit the finished mobile app blueprint. Call this exactly once, after choosing every id and checking that every screen and model reference exists.",
  website_app:
    "Emit the finished website and app blueprint. Call this exactly once, after choosing every id and checking that every page, screen and model reference exists.",
  web_platform:
    "Emit the finished web platform blueprint. Call this exactly once, after choosing every id and checking that every page and model reference exists.",
};

const SCHEMAS: Record<BlueprintKind, z.ZodType> = {
  website: websiteBlueprintSchema,
  automation: automationBlueprintSchema,
  agent: agentBlueprintSchema,
  app: appBlueprintSchema,
  website_app: websiteAppBlueprintSchema,
  web_platform: webPlatformBlueprintSchema,
};

/** Closes every object to unknown keys, drops $schema and defaults. Mutates `node`. */
export function tidy(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(tidy);
    return;
  }
  if (typeof node !== "object" || node === null) {
    return;
  }
  const record = node as JsonSchema;
  delete record.$schema;
  delete record.default;
  if (typeof record.properties === "object" && record.properties !== null) {
    record.additionalProperties = false;
  }
  Object.values(record).forEach(tidy);
}

/** Turns raw JSON Schema for a kind into the tool's input_schema. Pure, so it can be tested without zod. */
export function finalizeToolSchema(kind: BlueprintKind, raw: JsonSchema): KindTool["input_schema"] {
  const schema = JSON.parse(JSON.stringify(raw)) as JsonSchema;
  tidy(schema);

  if (JSON.stringify(schema).includes('"$ref"')) {
    throw new Error(`Tool schema for "${kind}" contains $ref. Expected a fully inlined schema.`);
  }
  const properties = schema.properties as Record<string, unknown> | undefined;
  if (schema.type !== "object" || typeof properties !== "object" || properties === null) {
    throw new Error(`Tool schema for "${kind}" is not an object schema.`);
  }

  for (const field of SERVER_OWNED_FIELDS) {
    delete properties[field];
  }
  const required = new Set<string>(
    (Array.isArray(schema.required) ? (schema.required as string[]) : []).filter(
      (field) => !SERVER_OWNED_FIELDS.includes(field),
    ),
  );
  for (const field of REQUIRED_TOP_LEVEL[kind]) {
    if (!(field in properties)) {
      throw new Error(`Tool schema for "${kind}" has no "${field}" property.`);
    }
    required.add(field);
  }
  schema.required = [...required];

  return schema as KindTool["input_schema"];
}

/**
 * Drift guards. Throws when the tool, the prompt and the patch registry disagree:
 * - every collection the patch layer can edit exists in the tool schema
 * - every collection's id prefix is named in the system prompt
 */
export function assertKindConsistency(kind: BlueprintKind, schema: KindTool["input_schema"], prompt: string): void {
  const properties = schema.properties as Record<string, JsonSchema>;

  for (const collection of KIND_COLLECTIONS[kind]) {
    const property = properties[collection];
    if (property === undefined) {
      throw new Error(`Tool schema for "${kind}" is missing collection "${collection}".`);
    }
    const idSchema = ((property.items as JsonSchema | undefined)?.properties as Record<string, JsonSchema> | undefined)?.id;
    const prefix = typeof idSchema?.pattern === "string" ? /^\^([a-z]+)_/.exec(idSchema.pattern)?.[1] : undefined;
    if (prefix === undefined) {
      throw new Error(`Collection "${collection}" of "${kind}" has no readable id prefix.`);
    }
    if (!prompt.includes(`${prefix}_`)) {
      throw new Error(`The "${kind}" system prompt never mentions the id prefix "${prefix}_" (${collection}).`);
    }
  }
}

function build(kind: BlueprintKind): KindGeneration {
  const raw = z.toJSONSchema(SCHEMAS[kind], { io: "input", unrepresentable: "any" }) as JsonSchema;
  const input_schema = finalizeToolSchema(kind, raw);
  const systemPrompt = KIND_SYSTEM_PROMPTS[kind];
  assertKindConsistency(kind, input_schema, systemPrompt);

  return {
    kind,
    toolName: KIND_TOOL_NAMES[kind],
    systemPrompt,
    tool: { name: KIND_TOOL_NAMES[kind], description: TOOL_DESCRIPTIONS[kind], input_schema },
  };
}

const cache = new Map<BlueprintKind, KindGeneration>();

export function getKindGeneration(kind: BlueprintKind): KindGeneration {
  let generation = cache.get(kind);
  if (generation === undefined) {
    generation = build(kind);
    cache.set(kind, generation);
  }
  return generation;
}

/** Call once at boot. Builds every kind and throws on the first inconsistency. */
export function assertKindGenerationReady(): void {
  for (const kind of BLUEPRINT_KINDS) {
    getKindGeneration(kind);
  }
}

/** Adds the fields the model may not set. Use on the tool's input before validating it. */
export function withServerFields(kind: BlueprintKind, modelInput: unknown): Record<string, unknown> {
  const base =
    typeof modelInput === "object" && modelInput !== null && !Array.isArray(modelInput)
      ? (modelInput as Record<string, unknown>)
      : {};
  return { ...base, kind, schema_version: BLUEPRINT_V2_SCHEMA_VERSION, revision: 1 };
}
