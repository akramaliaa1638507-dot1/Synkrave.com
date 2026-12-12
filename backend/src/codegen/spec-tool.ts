import { z } from "zod/v4";
import { tidy } from "../lib/kind-tools";
import { BUILD_SPEC_TOOL_NAME, buildSpecSystemPrompt } from "./spec-prompts";
import { BLUEPRINT_KINDS, specModelSchemaFor, type BuildSpecKind } from "./spec-schema";

/**
 * The tool the model fills in to make a build spec (phase 9). Same method as lib/kind-tools.ts:
 * the tool's input_schema is derived from the zod schema, not copied by hand, so the schema the
 * model fills in cannot drift from the schema we validate against. tidy() is the one helper reused
 * from kind-tools.ts (it was made exportable for this, nothing else there changed).
 *
 * Built lazily and remembered. assertBuildSpecReady() builds every kind and throws on the first
 * mismatch, so a test (and optionally server boot) catches a broken schema or prompt early.
 */

type JsonSchema = Record<string, unknown>;

export interface BuildSpecTool {
  name: string;
  description: string;
  input_schema: { type: "object"; [key: string]: unknown };
}

export interface BuildSpecGeneration {
  kind: BuildSpecKind;
  toolName: string;
  systemPrompt: string;
  tool: BuildSpecTool;
}

const TOOL_DESCRIPTION =
  "Emit the finished short build spec. Call this exactly once, after choosing every id and checking that every view reference exists.";

/** Every id prefix (view, data, feat, tool, trg, step) that the schema asks for, found by reading its id patterns. */
export function idPrefixesIn(schema: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const record = node as JsonSchema;
    if (typeof record.pattern === "string") {
      const match = /^\^([a-z]+)_/.exec(record.pattern);
      if (match?.[1] !== undefined) found.add(match[1]);
    }
    Object.values(record).forEach(walk);
  };
  walk(schema);
  return [...found].sort();
}

/** Throws when the schema and the prompt disagree: every id prefix of the schema must be named in the prompt. */
export function assertSpecConsistency(kind: BuildSpecKind, inputSchema: unknown, prompt: string): void {
  const prefixes = idPrefixesIn(inputSchema);
  if (prefixes.length === 0) {
    throw new Error(`The build spec schema for "${kind}" has no readable id prefixes.`);
  }
  for (const prefix of prefixes) {
    if (!prompt.includes(`${prefix}_`)) {
      throw new Error(`The build spec prompt for "${kind}" never mentions the id prefix "${prefix}_".`);
    }
  }
}

function build(kind: BuildSpecKind): BuildSpecGeneration {
  const raw = z.toJSONSchema(specModelSchemaFor(kind), { io: "input", unrepresentable: "any" }) as JsonSchema;
  const schema = JSON.parse(JSON.stringify(raw)) as JsonSchema;
  tidy(schema);
  if (JSON.stringify(schema).includes('"$ref"')) {
    throw new Error(`Build spec schema for "${kind}" contains $ref. Expected a fully inlined schema.`);
  }
  if (schema.type !== "object" || typeof schema.properties !== "object" || schema.properties === null) {
    throw new Error(`Build spec schema for "${kind}" is not an object schema.`);
  }
  const systemPrompt = buildSpecSystemPrompt(kind);
  assertSpecConsistency(kind, schema, systemPrompt);
  return {
    kind,
    toolName: BUILD_SPEC_TOOL_NAME,
    systemPrompt,
    tool: { name: BUILD_SPEC_TOOL_NAME, description: TOOL_DESCRIPTION, input_schema: schema as BuildSpecTool["input_schema"] },
  };
}

const cache = new Map<BuildSpecKind, BuildSpecGeneration>();

export function getBuildSpecGeneration(kind: BuildSpecKind): BuildSpecGeneration {
  let generation = cache.get(kind);
  if (generation === undefined) {
    generation = build(kind);
    cache.set(kind, generation);
  }
  return generation;
}

export function assertBuildSpecReady(): void {
  for (const kind of BLUEPRINT_KINDS) {
    getBuildSpecGeneration(kind);
  }
}
