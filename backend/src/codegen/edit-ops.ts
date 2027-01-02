import { z } from "zod/v4";
import type { BuildTarget } from "./spec-schema";
import type { FileMap } from "./generator";
import { FILE_LIMITS } from "./limits";
import { MAX_OPS_PER_EDIT } from "./edit-limits";
import { EXPO_ACCOUNT_PATHS } from "./generators/expo-accounts";
import { ACCOUNT_PATHS } from "./generators/web-accounts";
import { isSafePath } from "./validate-files";

/**
 * File edits for chat fixes (phase 17): small operations on a stored file set, never whole files.
 * Pure. The model proposes operations, applyEdits checks and applies them to a COPY, and nothing is saved
 * until the person accepts.
 *
 *   replace  { path, find, replace }   find must appear EXACTLY ONCE in the file
 *   create   { path, content }         the file must not exist yet
 *   delete   { path }                  the file must exist
 *
 * Operations run in order, so a later one sees the result of an earlier one.
 */

export const editOpSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("replace"),
    path: z.string().min(1).max(FILE_LIMITS.maxPathChars),
    find: z.string().min(1).max(20_000),
    replace: z.string().max(FILE_LIMITS.maxFileChars),
  }),
  z.strictObject({
    op: z.literal("create"),
    path: z.string().min(1).max(FILE_LIMITS.maxPathChars),
    content: z.string().max(FILE_LIMITS.maxFileChars),
  }),
  z.strictObject({ op: z.literal("delete"), path: z.string().min(1).max(FILE_LIMITS.maxPathChars) }),
]);
export type EditOp = z.infer<typeof editOpSchema>;

export const editOpsSchema = z.array(editOpSchema).min(1).max(MAX_OPS_PER_EDIT);

/** Never edited by chat, in any project. */
const ALWAYS_PROTECTED = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb"]);
/** Never deleted by chat, in any project. */
const NEVER_DELETE = new Set(["package.json", "tsconfig.json", "next.config.ts", "app.json", ".gitignore"]);

/**
 * Files Synkrave wrote itself that hold the safety of an agent or an automation (cost limits, secrets,
 * the host allowlist, the dry-run switch). A chat fix must not weaken them, so these cannot be edited by
 * chat. Text files such as the agent rules (lib/agent-config.ts) and the steps stay editable.
 */
const PROTECTED_BY_TARGET: Partial<Record<BuildTarget, (path: string) => boolean>> = {
  // .env.example only names settings, so a fix may change it.
  expo: (p) => (EXPO_ACCOUNT_PATHS as readonly string[]).includes(p),
  web: (p) => p !== ".env.example" && (ACCOUNT_PATHS as readonly string[]).includes(p),
  agent: (p) =>
    p === "lib/actions.ts" ||
    p === "proxy.ts" ||
    p === "lib/team.ts" ||
    p === "app/api/cron/run/route.ts" ||
    p === "lib/agent-loop.ts" ||
    p === "lib/agent-types.ts" ||
    p === "app/api/chat/route.ts",
  automation: (p) =>
    p === "lib/connectors.ts" ||
    p === "lib/workflow.ts" ||
    p === "lib/automation-types.ts" ||
    p.startsWith("app/api/trigger/") ||
    p.startsWith("app/api/cron/"),
};

export function isProtectedPath(target: BuildTarget, path: string): boolean {
  return ALWAYS_PROTECTED.has(path) || (PROTECTED_BY_TARGET[target]?.(path) ?? false);
}

export type ApplyResult =
  | {
      ok: true;
      files: FileMap;
      /** Files touched, in first-touch order. */
      touched: string[];
      /** Content of each touched file BEFORE the edit, or null when it did not exist. Used to undo. */
      before: Record<string, string | null>;
    }
  | { ok: false; errors: string[] };

function countOccurrences(text: string, part: string): number {
  let count = 0;
  let from = 0;
  while (count < 2) {
    const at = text.indexOf(part, from);
    if (at === -1) break;
    count += 1;
    from = at + part.length;
  }
  return count;
}

export function applyEdits(original: FileMap, ops: readonly EditOp[], target: BuildTarget): ApplyResult {
  const errors: string[] = [];
  if (ops.length === 0) return { ok: false, errors: ["There is nothing to change."] };
  if (ops.length > MAX_OPS_PER_EDIT) return { ok: false, errors: [`More than ${MAX_OPS_PER_EDIT} changes in one fix.`] };

  const files: FileMap = { ...original };
  const touched: string[] = [];
  const before: Record<string, string | null> = {};
  const touch = (path: string) => {
    if (!(path in before)) {
      before[path] = path in original ? (original[path] as string) : null;
      touched.push(path);
    }
  };

  ops.forEach((op, index) => {
    const label = `Change ${index + 1} (${op.path})`;
    if (!isSafePath(op.path)) {
      errors.push(`${label}: that path is not allowed.`);
      return;
    }
    if (isProtectedPath(target, op.path)) {
      errors.push(`${label}: this file is part of the fixed safety code and cannot be changed by chat.`);
      return;
    }
    if (op.op === "replace") {
      const current = files[op.path];
      if (current === undefined) {
        errors.push(`${label}: the file does not exist.`);
        return;
      }
      const found = countOccurrences(current, op.find);
      if (found === 0) {
        errors.push(`${label}: the text to replace was not found. It must be copied exactly from the file.`);
        return;
      }
      if (found > 1) {
        errors.push(`${label}: the text to replace appears more than once. Include more of the surrounding lines so it is unique.`);
        return;
      }
      if (op.find === op.replace) {
        errors.push(`${label}: the new text is the same as the old text.`);
        return;
      }
      touch(op.path);
      files[op.path] = current.replace(op.find, () => op.replace);
    } else if (op.op === "create") {
      if (op.path in files) {
        errors.push(`${label}: the file already exists. Use a replace change for an existing file.`);
        return;
      }
      touch(op.path);
      files[op.path] = op.content;
    } else {
      if (!(op.path in files)) {
        errors.push(`${label}: the file does not exist.`);
        return;
      }
      if (NEVER_DELETE.has(op.path)) {
        errors.push(`${label}: this file cannot be deleted.`);
        return;
      }
      touch(op.path);
      delete files[op.path];
    }
  });

  for (const path of touched) {
    const content = files[path];
    if (content !== undefined && (content.length > FILE_LIMITS.maxFileChars || content.includes("\u0000"))) {
      errors.push(`${path}: the file would be too large or contain an unsupported character.`);
    }
  }
  if (Object.keys(files).length > FILE_LIMITS.maxFiles) errors.push(`The project would have more than ${FILE_LIMITS.maxFiles} files.`);
  const total = Object.values(files).reduce((sum, c) => sum + c.length, 0);
  if (total > FILE_LIMITS.maxTotalChars) errors.push("The project would be too large.");
  if (errors.length > 0) return { ok: false, errors };
  if (touched.every((p) => (original[p] ?? null) === (files[p] ?? null)))
    return { ok: false, errors: ["The change would not alter anything."] };
  return { ok: true, files, touched, before };
}

export interface FileChange {
  path: string;
  action: "created" | "changed" | "deleted";
}

/** A short description of what a proposal does, for the screen. */
export function changesOf(before: Record<string, string | null>, after: FileMap): FileChange[] {
  return Object.entries(before)
    .map(([path, old]): FileChange | undefined => {
      const now = after[path];
      if (old === null && now !== undefined) return { path, action: "created" };
      if (old !== null && now === undefined) return { path, action: "deleted" };
      if (old !== null && now !== undefined && old !== now) return { path, action: "changed" };
      return undefined;
    })
    .filter((c): c is FileChange => c !== undefined);
}

/**
 * Undoes an accepted edit: the files go back to their content before it. Used by the undo route.
 * Pure: returns the file set after the undo.
 */
export function revertFiles(current: FileMap, before: Record<string, string | null>): FileMap {
  const files: FileMap = { ...current };
  for (const [path, content] of Object.entries(before)) {
    if (content === null) delete files[path];
    else files[path] = content;
  }
  return files;
}
