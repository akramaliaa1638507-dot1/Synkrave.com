import type { BlueprintValidationIssue } from "./validation";
import { formatIssuePath, isJsonObject } from "./validation";
import {
  KIND_COLLECTIONS,
  KIND_OBJECT_FIELDS,
  KIND_ROOT_FIELDS,
  validateKindBlueprint,
  type KindBlueprint,
} from "./blueprint-kinds";
import { blueprintPatchSchema, type BlueprintPatchOp } from "./blueprint-patch";

/**
 * Applies a patch to a category blueprint. Pure: no database, no network.
 *
 * All or nothing. The patch runs against a deep copy, the result is re-validated with the
 * full category schema (including every cross-reference), and only then returned. On any
 * failure the caller keeps the blueprint it already had and gets a message it can hand
 * back to the model to retry.
 */

export type ApplyPatchFailure =
  | { ok: false; code: "invalid_patch"; issues: BlueprintValidationIssue[] }
  | { ok: false; code: "invalid_blueprint"; issues: BlueprintValidationIssue[] }
  | { ok: false; code: "revision_conflict"; currentRevision: number }
  | { ok: false; code: "op_failed"; opIndex: number; message: string }
  | { ok: false; code: "invalid_result"; issues: BlueprintValidationIssue[] };

export type ApplyPatchResult =
  | { ok: true; blueprint: KindBlueprint; revision: number; applied: number }
  | ApplyPatchFailure;

type Doc = Record<string, unknown>;
type Item = Record<string, unknown>;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const LOCKED_FIELDS = new Set(["kind", "revision", "schema_version", "id"]);

class OpError extends Error {}

function fail(message: string): never {
  throw new OpError(message);
}

/**
 * Scans the raw patch before zod touches it. Zod's record parsing can swallow a `__proto__`
 * key without reporting it, so the check has to happen on the untouched input.
 * Too-deep nesting is rejected the same way.
 */
function hasForbiddenKey(value: unknown, depth = 0): boolean {
  if (depth > 10) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some((entry) => hasForbiddenKey(entry, depth + 1));
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    return Object.keys(record).some((key) => FORBIDDEN_KEYS.has(key) || hasForbiddenKey(record[key], depth + 1));
  }
  return false;
}

function itemsOf(doc: Doc, kind: keyof typeof KIND_COLLECTIONS, collection: string): Item[] {
  if (!KIND_COLLECTIONS[kind].includes(collection)) {
    fail(`"${collection}" is not a collection of a ${kind} blueprint`);
  }
  const items = doc[collection];
  if (!Array.isArray(items)) {
    fail(`"${collection}" is missing`);
  }
  return items as Item[];
}

function indexOfId(items: Item[], id: string, collection: string): number {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) {
    fail(`no item with id "${id.slice(0, 48)}" in ${collection}`);
  }
  return index;
}

/** Position to insert at: after `afterId`, or the end when null/undefined. */
function insertionIndex(items: Item[], afterId: string | null | undefined, collection: string): number {
  return afterId === null || afterId === undefined ? items.length : indexOfId(items, afterId, collection) + 1;
}

function applyOp(doc: Doc, kind: keyof typeof KIND_COLLECTIONS, op: BlueprintPatchOp): void {
  switch (op.op) {
    case "add_item": {
      const items = itemsOf(doc, kind, op.collection);
      if (typeof op.item.id !== "string") {
        fail("a new item needs a string id");
      }
      if (items.some((item) => item.id === op.item.id)) {
        fail(`id "${String(op.item.id).slice(0, 48)}" already exists in ${op.collection}`);
      }
      items.splice(insertionIndex(items, op.after_id, op.collection), 0, { ...op.item });
      return;
    }
    case "update_item": {
      const items = itemsOf(doc, kind, op.collection);
      const index = indexOfId(items, op.id, op.collection);
      if ("id" in op.changes) {
        fail("ids are immutable. Remove the item and add a new one instead");
      }
      items[index] = { ...items[index], ...op.changes };
      return;
    }
    case "remove_item": {
      const items = itemsOf(doc, kind, op.collection);
      items.splice(indexOfId(items, op.id, op.collection), 1);
      return;
    }
    case "move_item": {
      const items = itemsOf(doc, kind, op.collection);
      if (op.after_id === op.id) {
        fail("an item cannot be moved after itself");
      }
      const [moved] = items.splice(indexOfId(items, op.id, op.collection), 1);
      const target = op.after_id === null ? 0 : indexOfId(items, op.after_id, op.collection) + 1;
      items.splice(target, 0, moved);
      return;
    }
    case "set_field": {
      if (!("value" in op)) {
        fail("set_field needs a value");
      }
      if (FORBIDDEN_KEYS.has(op.field) || LOCKED_FIELDS.has(op.field)) {
        fail(`field "${op.field}" cannot be set`);
      }
      if (op.target === "root") {
        if (!(KIND_ROOT_FIELDS as readonly string[]).includes(op.field)) {
          fail(`root field must be one of: ${KIND_ROOT_FIELDS.join(", ")}`);
        }
        doc[op.field] = op.value;
        return;
      }
      if (!KIND_OBJECT_FIELDS[kind].includes(op.target)) {
        fail(`"${op.target}" is not a settable object of a ${kind} blueprint`);
      }
      const target = doc[op.target];
      if (!isJsonObject(target) || !(op.field in target)) {
        fail(`"${op.target}" has no field "${op.field}"`);
      }
      (target as Item)[op.field] = op.value;
      return;
    }
  }
}

export function applyBlueprintPatch(current: unknown, patchInput: unknown): ApplyPatchResult {
  if (hasForbiddenKey(patchInput)) {
    return {
      ok: false,
      code: "invalid_patch",
      issues: [{ path: "(root)", message: "patch contains a disallowed key or is nested too deeply" }],
    };
  }

  const patch = blueprintPatchSchema.safeParse(patchInput);
  if (!patch.success) {
    return {
      ok: false,
      code: "invalid_patch",
      issues: patch.error.issues.slice(0, 20).map((issue) => ({
        path: formatIssuePath(issue.path),
        message: issue.message,
      })),
    };
  }

  const validCurrent = validateKindBlueprint(current);
  if (!validCurrent.success || validCurrent.kind === null || validCurrent.data === null) {
    return { ok: false, code: "invalid_blueprint", issues: validCurrent.issues };
  }

  const { kind, data } = validCurrent;
  if (patch.data.base_revision !== data.revision) {
    return { ok: false, code: "revision_conflict", currentRevision: data.revision };
  }

  const draft = JSON.parse(JSON.stringify(data)) as Doc;
  for (let index = 0; index < patch.data.ops.length; index += 1) {
    try {
      applyOp(draft, kind, patch.data.ops[index]);
    } catch (error) {
      if (error instanceof OpError) {
        return { ok: false, code: "op_failed", opIndex: index, message: error.message };
      }
      throw error;
    }
  }

  draft.revision = data.revision + 1;
  const result = validateKindBlueprint(draft);
  if (!result.success || result.data === null) {
    return { ok: false, code: "invalid_result", issues: result.issues };
  }
  return { ok: true, blueprint: result.data, revision: result.data.revision, applied: patch.data.ops.length };
  }
