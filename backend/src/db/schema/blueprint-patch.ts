import { z } from "zod/v4";

/**
 * The patch contract the Phase 3 chat editor will speak. The model never rewrites a whole
 * blueprint: it proposes a small list of ops, and the server applies them atomically
 * (see blueprintPatchApply.ts).
 *
 * Ops address items by stable id. `base_revision` is the revision the model was looking at, so
 * an edit made against a stale copy is rejected instead of silently overwriting newer work.
 * Removing an item does not cascade. If something still points at it, the whole patch fails
 * and the model must include the fix-ups in the same patch.
 */

const collectionName = z.string().min(1).max(40);
const itemId = z.string().min(1).max(48);
const plainObject = z.record(z.string(), z.unknown());

export const MAX_PATCH_OPS = 50;

export const blueprintPatchOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add_item"),
    collection: collectionName,
    item: plainObject,
    /** Insert after this item. Null or omitted appends to the end. */
    after_id: itemId.nullable().optional(),
  }),
  z.object({
    op: z.literal("update_item"),
    collection: collectionName,
    id: itemId,
    /** Shallow merge. Arrays and objects inside are replaced whole. `id` cannot be changed. */
    changes: plainObject,
  }),
  z.object({ op: z.literal("remove_item"), collection: collectionName, id: itemId }),
  z.object({
    op: z.literal("move_item"),
    collection: collectionName,
    id: itemId,
    /** Null moves the item to the front. */
    after_id: itemId.nullable(),
  }),
  z.object({
    op: z.literal("set_field"),
    /** "root" for app_name and summary, otherwise a singleton object such as "design" or "profile". */
    target: z.string().min(1).max(40),
    field: z.string().min(1).max(40),
    value: z.unknown(),
  }),
]);

export const blueprintPatchSchema = z.object({
  base_revision: z.number().int().positive(),
  summary: z.string().max(200).default(""),
  ops: z.array(blueprintPatchOpSchema).min(1).max(MAX_PATCH_OPS),
});

export type BlueprintPatchOp = z.infer<typeof blueprintPatchOpSchema>;
export type BlueprintPatch = z.infer<typeof blueprintPatchSchema>;
