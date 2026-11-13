import type { BlueprintView, LegacyBlueprintView } from "./api";
import { checkKindBlueprint } from "./kindChecks";
import { isKindBlueprint } from "./blueprintSummary";

/**
 * A local, instant check of a generated blueprint. It runs on the device, costs nothing and never
 * changes the blueprint. It reports what a developer would want to know before using the result.
 *
 * Errors mean the blueprint is not usable. Warnings are suggestions.
 * Entities, APIs and fields arrive as loosely typed data, so every read is defensive.
 */

/** One counter chip on the result card. Each blueprint kind supplies its own set. */
export interface BlueprintStat {
  label: string;
  value: number;
}

export type CheckLevel = "error" | "warning";

export interface CheckIssue {
  level: CheckLevel;
  message: string;
}

export interface BlueprintCheck {
  /** False when there is at least one error. */
  ok: boolean;
  stats: BlueprintStat[];
  issues: CheckIssue[];
}

const MAX_ISSUES = 30;
const MAX_LABEL = 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  return trimmed.length > MAX_LABEL ? `${trimmed.slice(0, MAX_LABEL)}...` : trimmed;
}

function readFields(entity: Record<string, unknown>): unknown[] | null {
  for (const key of ["fields", "columns", "attributes"]) {
    const value = entity[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return null;
}

function hasIdField(entityName: string, fieldNames: string[]): boolean {
  const lowered = entityName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return fieldNames.some((name) => {
    const field = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    return field === "id" || field === "uuid" || field === `${lowered}id`;
  });
}

export function checkBlueprint(blueprint: BlueprintView): BlueprintCheck {
  if (isKindBlueprint(blueprint)) {
    return checkKindBlueprint(blueprint);
  }
  return checkLegacyBlueprint(blueprint);
}

function checkLegacyBlueprint(blueprint: LegacyBlueprintView): BlueprintCheck {
  const issues: CheckIssue[] = [];
  const add = (level: CheckLevel, message: string) => {
    if (issues.length < MAX_ISSUES) {
      issues.push({ level, message });
    }
  };

  let fieldTotal = 0;
  const seenEntities = new Set<string>();

  if (blueprint.entities.length === 0) {
    add("error", "No entities were generated.");
  }

  blueprint.entities.forEach((entity, index) => {
    if (!isRecord(entity)) {
      add("warning", `Entity ${index + 1} is not a valid object.`);
      return;
    }

    const name = readName(entity["name"]);
    if (name === null) {
      add("warning", `Entity ${index + 1} has no name.`);
    } else {
      const key = name.toLowerCase();
      if (seenEntities.has(key)) {
        add("warning", `"${name}" appears more than once.`);
      }
      seenEntities.add(key);
    }
    const label = name ?? `Entity ${index + 1}`;

    const fields = readFields(entity);
    if (fields === null || fields.length === 0) {
      add("warning", `"${label}" has no fields.`);
      return;
    }

    fieldTotal += fields.length;
    const fieldNames: string[] = [];
    const seenFields = new Set<string>();

    for (const field of fields) {
      const fieldName = isRecord(field) ? readName(field["name"]) : readName(field);
      if (fieldName === null) {
        add("warning", `"${label}" has a field without a name.`);
        continue;
      }
      const key = fieldName.toLowerCase();
      if (seenFields.has(key)) {
        add("warning", `"${label}" has the field "${fieldName}" more than once.`);
      }
      seenFields.add(key);
      fieldNames.push(fieldName);
    }

    if (fieldNames.length > 0 && !hasIdField(label, fieldNames)) {
      add("warning", `"${label}" has no id field. Most tables need a primary key.`);
    }
  });

  if (blueprint.apis.length === 0) {
    add("warning", "No API endpoints were generated.");
  }

  const seenApis = new Set<string>();
  blueprint.apis.forEach((api, index) => {
    if (!isRecord(api)) {
      add("warning", `API endpoint ${index + 1} is not a valid object.`);
      return;
    }
    const method = readName(api["method"]);
    const route = readName(api["route"]) ?? readName(api["path"]);
    if (method === null || route === null) {
      add("warning", `API endpoint ${index + 1} needs a method and a route.`);
      return;
    }
    const key = `${method.toUpperCase()} ${route.toLowerCase()}`;
    if (seenApis.has(key)) {
      add("warning", `${method.toUpperCase()} ${route} appears more than once.`);
    }
    seenApis.add(key);
  });

  return {
    ok: !issues.some((issue) => issue.level === "error"),
    stats: [
      { label: "Entities", value: blueprint.entities.length },
      { label: "Fields", value: fieldTotal },
      { label: "Endpoints", value: blueprint.apis.length },
      { label: "Pages", value: blueprint.pages.length },
      { label: "Flows", value: blueprint.user_flows.length },
    ],
    issues,
  };
}
