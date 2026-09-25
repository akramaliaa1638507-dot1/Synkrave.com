import { blueprintSchema, type Blueprint } from "./blueprint";

/**
 * Strict validation for the blueprint contract defined in ./blueprint.
 *
 * Use this file at trust boundaries:
 * - `parseJsonObject` turns raw model text into a plain object without throwing.
 * - `validateBlueprint` checks a value against the contract and reports readable issues.
 * - `assertValidBlueprint` is the last guard before any database write. It throws.
 *
 * Nothing here repairs data. Repairing is the job of ./normalize, which always
 * finishes by passing its output through the same schema.
 *
 * Error output never echoes the rejected values, only paths and schema messages,
 * so model output or user input cannot leak into logs or API responses through it.
 */

/** Upper bound for raw JSON text accepted from a model or a client. */
export const MAX_BLUEPRINT_JSON_CHARS = 200_000;

const MAX_REPORTED_ISSUES = 20;

export interface BlueprintValidationIssue {
  path: string;
  message: string;
}

export type BlueprintValidationResult =
  | { success: true; data: Blueprint }
  | { success: false; issues: BlueprintValidationIssue[] };

export type JsonObjectParseResult =
  | { success: true; value: Record<string, unknown> }
  | { success: false; reason: string };

function summarizeIssues(issues: BlueprintValidationIssue[]): string {
  const first = issues.slice(0, 3).map((issue) => `${issue.path}: ${issue.message}`);
  const rest = issues.length - first.length;
  return rest > 0 ? `${first.join("; ")} (+${rest} more)` : first.join("; ");
}

export class BlueprintValidationError extends Error {
  readonly issues: BlueprintValidationIssue[];

  constructor(issues: BlueprintValidationIssue[]) {
    super(`Invalid blueprint: ${summarizeIssues(issues)}`);
    this.name = "BlueprintValidationError";
    this.issues = issues;
  }
}

/** True for plain `{}` objects and `Object.create(null)` objects. False for arrays, class instances and null. */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Formats a schema path like `entities[0].fields[2].name`. */
export function formatIssuePath(path: ReadonlyArray<PropertyKey>): string {
  if (path.length === 0) {
    return "(root)";
  }

  let formatted = "";
  for (const segment of path) {
    if (typeof segment === "number") {
      formatted += `[${segment}]`;
    } else {
      const name = String(segment);
      formatted += formatted === "" ? name : `.${name}`;
    }
  }
  return formatted;
}

/**
 * Checks `input` against the blueprint contract.
 * On success, `data` is the parsed value: unknown keys are stripped and defaults are applied.
 */
export function validateBlueprint(input: unknown): BlueprintValidationResult {
  const result = blueprintSchema.safeParse(input);

  if (result.success) {
    return { success: true, data: result.data };
  }

  const all = result.error.issues;
  const issues: BlueprintValidationIssue[] = all.slice(0, MAX_REPORTED_ISSUES).map((issue) => ({
    path: formatIssuePath(issue.path),
    message: issue.message,
  }));

  if (all.length > MAX_REPORTED_ISSUES) {
    issues.push({
      path: "(root)",
      message: `${all.length - MAX_REPORTED_ISSUES} more issues omitted`,
    });
  }

  return { success: false, issues };
}

/** Safely reads the `issues` array off a failed validation result, whatever its exact declared shape. */
function extractValidationIssues(result: unknown): BlueprintValidationIssue[] {
  if (
    typeof result === "object" &&
    result !== null &&
    "issues" in result &&
    Array.isArray((result as { issues?: unknown }).issues)
  ) {
    return (result as { issues: BlueprintValidationIssue[] }).issues;
  }
  return [];
}

/**
 * Returns the parsed blueprint or throws BlueprintValidationError.
 * Call this immediately before writing to a jsonb blueprint column.
 */
export function assertValidBlueprint(input: unknown): Blueprint {
  const result = validateBlueprint(input);
  if (!result.success) {
    throw new BlueprintValidationError(extractValidationIssues(result));
  }
  return result.data;
}

/**
 * Extracts a JSON object from text that may contain a BOM, a markdown code fence,
 * or prose around the JSON. Never throws.
 *
 * Truncated JSON (for example when a model hits its token limit) is rejected on
 * purpose: guessing the missing part would store invented data.
 */
export function parseJsonObject(
  text: unknown,
  maxChars: number = MAX_BLUEPRINT_JSON_CHARS,
): JsonObjectParseResult {
  if (typeof text !== "string") {
    return { success: false, reason: "Input is not text" };
  }

  if (text.length > maxChars) {
    return { success: false, reason: `Input is longer than ${maxChars} characters` };
  }

  const cleaned = text.replace(/^\uFEFF/, "").trim();
  if (cleaned === "") {
    return { success: false, reason: "Input is empty" };
  }

  const candidates: string[] = [cleaned];

  const fenced = /```(?:json|JSON)?\s*([\s\S]*?)```/.exec(cleaned);
  const fencedBody = fenced?.[1]?.trim();
  if (fencedBody) {
    candidates.push(fencedBody);
  }

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    candidates.push(cleaned.slice(start, end + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isJsonObject(parsed)) {
        return { success: true, value: parsed };
      }
    } catch {
      // Try the next candidate.
    }
  }

  return { success: false, reason: "No complete JSON object found in the text" };
}
