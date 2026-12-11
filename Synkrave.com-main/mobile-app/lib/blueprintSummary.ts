import type { BlueprintView, KindBlueprintView, LegacyBlueprintView } from "./api";

/**
 * Pure helpers for telling blueprint kinds apart and describing them in one line. No React and no
 * network, so the state machine in lib/generationController.ts can use them and stay testable.
 *
 * A blueprint with no `kind` is the original website shape (schema_version 1).
 */

export function isKindBlueprint(blueprint: BlueprintView): blueprint is KindBlueprintView {
  return "kind" in blueprint && typeof blueprint.kind === "string";
}

export function isLegacyBlueprint(blueprint: BlueprintView): blueprint is LegacyBlueprintView {
  return !isKindBlueprint(blueprint);
}

function countOf(blueprint: object, key: string): number {
  const value = (blueprint as Record<string, unknown>)[key];
  return Array.isArray(value) ? value.length : 0;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "4 pages, 7 sections" for the success toast. Never throws, whatever shape arrives. */
export function summarizeBlueprint(blueprint: BlueprintView): string {
  if (isLegacyBlueprint(blueprint)) {
    return plural(countOf(blueprint, "entities"), "entity", "entities");
  }
  switch (blueprint.kind) {
    case "website":
      return `${plural(countOf(blueprint, "pages"), "page", "pages")}, ${plural(countOf(blueprint, "sections"), "section", "sections")}`;
    case "automation":
      return `${plural(countOf(blueprint, "triggers"), "trigger", "triggers")}, ${plural(countOf(blueprint, "steps"), "step", "steps")}`;
    case "agent":
      return `${plural(countOf(blueprint, "tools"), "tool", "tools")}, ${plural(countOf(blueprint, "guardrails"), "guardrail", "guardrails")}`;
    case "app":
      return `${plural(countOf(blueprint, "screens"), "screen", "screens")}, ${plural(countOf(blueprint, "models"), "model", "models")}`;
    case "website_app":
      return `${plural(countOf(blueprint, "pages"), "page", "pages")}, ${plural(countOf(blueprint, "screens"), "screen", "screens")}`;
    case "web_platform":
      return `${plural(countOf(blueprint, "pages"), "page", "pages")}, ${plural(countOf(blueprint, "models"), "model", "models")}`;
    default:
      return "ready";
  }
}
