import { apiFetch } from "@/lib/api/client";
import type { PublicPlan } from "@/lib/api/types";

/**
 * What GET /api/templates returns, written by hand from backend/src/routes/templates.ts and
 * backend/src/config/template-types.ts. Keep in step with them. Nothing here is validated at run
 * time yet. The server decides which templates are locked for the signed-in tier.
 */
export type BlueprintKind = "website" | "automation" | "agent" | "app" | "website_app" | "web_platform";

export interface TemplateDomain {
  id: string;
  label: string;
}

export interface TemplateCategory {
  id: BlueprintKind;
  label: string;
  summary: string;
  /** A Feather icon name from the server. components/home/template-icon.tsx maps it. */
  icon: string;
}

export interface Template {
  id: string;
  title: string;
  summary: string;
  description?: string;
  icon: string;
  domain: string;
  category?: BlueprintKind;
  /** "freeform" is the describe-your-own template, one per category. */
  promptMode: "fixed" | "freeform";
  tags: string[];
  locked: boolean;
}

export interface TemplateCatalog {
  plan?: PublicPlan;
  categories: TemplateCategory[];
  domains: TemplateDomain[];
  templates: Template[];
}

export function fetchTemplates(signal?: AbortSignal): Promise<TemplateCatalog> {
  return apiFetch<TemplateCatalog>("/api/templates", { signal });
}
