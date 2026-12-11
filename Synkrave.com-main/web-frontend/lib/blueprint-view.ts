/**
 * Plain helpers for showing a blueprint. No React, no network. The blueprint arrives as loose data
 * (its shape depends on kind), so every read here is defensive and never throws.
 *
 * Counts match the chips on the old result card (mobile-app/lib/kindChecks.ts). The on-device schema
 * check that sits next to them there is NOT ported yet.
 */
export interface BlueprintStat {
  label: string;
  value: number;
}

export const KIND_LABEL: Record<string, string> = {
  website: "Website",
  automation: "Automation",
  agent: "AI Agent",
  app: "App",
  website_app: "Website + App",
  web_platform: "Web Platform",
};

const MAX_SLUG_LENGTH = 48;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(doc: Record<string, unknown>, key: string): number {
  const value = doc[key];
  return Array.isArray(value) ? value.length : 0;
}

export function blueprintStats(blueprint: unknown, kind: string | null): BlueprintStat[] {
  if (!isRecord(blueprint)) return [];
  switch (kind) {
    case "website":
      return [
        { label: "Pages", value: count(blueprint, "pages") },
        { label: "Sections", value: count(blueprint, "sections") },
        { label: "Forms", value: count(blueprint, "forms") },
        { label: "Integrations", value: count(blueprint, "integrations") },
      ];
    case "automation":
      return [
        { label: "Triggers", value: count(blueprint, "triggers") },
        { label: "Steps", value: count(blueprint, "steps") },
        { label: "Integrations", value: count(blueprint, "integrations") },
        { label: "Error policies", value: count(blueprint, "error_policies") },
      ];
    case "app":
      return [
        { label: "Screens", value: count(blueprint, "screens") },
        { label: "Blocks", value: count(blueprint, "blocks") },
        { label: "Models", value: count(blueprint, "models") },
        { label: "Endpoints", value: count(blueprint, "endpoints") },
      ];
    case "website_app":
      return [
        { label: "Pages", value: count(blueprint, "pages") },
        { label: "Screens", value: count(blueprint, "screens") },
        { label: "Models", value: count(blueprint, "models") },
        { label: "Endpoints", value: count(blueprint, "endpoints") },
      ];
    case "web_platform":
      return [
        { label: "Pages", value: count(blueprint, "pages") },
        { label: "Sections", value: count(blueprint, "sections") },
        { label: "Models", value: count(blueprint, "models") },
        { label: "Endpoints", value: count(blueprint, "endpoints") },
      ];
    case "agent":
      return [
        { label: "Tools", value: count(blueprint, "tools") },
        { label: "Guardrails", value: count(blueprint, "guardrails") },
        { label: "Workflows", value: count(blueprint, "workflows") },
        { label: "Handoffs", value: count(blueprint, "handoffs") },
        { label: "Test cases", value: count(blueprint, "eval_cases") },
      ];
    default:
      // The older format (no kind).
      return [
        { label: "Entities", value: count(blueprint, "entities") },
        { label: "Endpoints", value: count(blueprint, "apis") },
        { label: "Pages", value: count(blueprint, "pages") },
        { label: "Flows", value: count(blueprint, "user_flows") },
      ];
  }
}

export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return slug === "" ? "blueprint" : slug;
}
