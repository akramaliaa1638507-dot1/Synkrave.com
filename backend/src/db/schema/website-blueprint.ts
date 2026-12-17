import { z } from "zod/v4";
import {
  KIND_LIMITS,
  addIntegrityIssues,
  blueprintBaseShape,
  bodyText,
  duplicateIdIssues,
  idSchema,
  idSet,
  labelText,
  nameText,
  optionalRef,
  unknownRefIssues,
  type IntegrityIssue,
} from "./blueprint-common";

/**
 * Website blueprint: what a site is made of, page by page and section by section.
 *
 * Sections are a top-level collection that points at a page (`page_id`) instead of living
 * inside it. That is what lets the chat editor say "change the pricing heading" or "add a FAQ
 * after the hero" as one small op. Section order within a page is array order.
 * Navigation is derived from `pages[].in_nav` and page order, so there is no second list to
 * keep in sync.
 */

export const WEBSITE_SECTION_TYPES = [
  "hero",
  "features",
  "services",
  "about",
  "pricing",
  "testimonials",
  "faq",
  "cta",
  "gallery",
  "contact",
  "team",
  "stats",
  "logos",
  "content",
] as const;

export const WEBSITE_FORM_FIELD_TYPES = ["text", "email", "phone", "textarea", "select", "checkbox", "date", "file"] as const;

export const WEBSITE_LIMITS = {
  maxPages: 30,
  maxSections: 200,
  maxForms: 15,
  maxIntegrations: 20,
  maxPalette: 8,
  maxFormFields: 30,
} as const;

/** Top-level collections and singleton objects. The patch layer reads these lists. */
export const WEBSITE_COLLECTIONS = ["pages", "sections", "forms", "integrations"] as const;
export const WEBSITE_OBJECT_FIELDS = ["brief", "design", "stack"] as const;

export const websitePageSchema = z.object({
  id: idSchema("page"),
  name: nameText,
  path: z
    .string()
    .max(KIND_LIMITS.maxPathLength)
    .regex(/^\/[a-z0-9\-/]*$/, "path must start with / and use lowercase letters, numbers, - and /"),
  title: labelText,
  meta_description: z.string().max(200).default(""),
  purpose: bodyText.default(""),
  in_nav: z.boolean().default(true),
});

export const websiteSectionSchema = z.object({
  id: idSchema("sec"),
  page_id: idSchema("page"),
  type: z.enum(WEBSITE_SECTION_TYPES),
  heading: z.string().max(KIND_LIMITS.maxLabelLength).default(""),
  body: bodyText.default(""),
  cta_label: z.string().max(60).default(""),
  /** A page id (`page_pricing`) or an external URL. */
  cta_target: z.string().max(KIND_LIMITS.maxPathLength).default(""),
  items: z
    .array(z.object({ title: labelText, description: bodyText.default("") }))
    .max(KIND_LIMITS.maxNestedItems)
    .default([]),
});

export const websiteFormSchema = z.object({
  id: idSchema("form"),
  name: nameText,
  purpose: bodyText.default(""),
  placed_on: optionalRef,
  fields: z
    .array(z.object({ name: nameText, type: z.enum(WEBSITE_FORM_FIELD_TYPES), required: z.boolean().default(true) }))
    .max(WEBSITE_LIMITS.maxFormFields)
    .default([]),
  destination: z.enum(["email", "crm", "webhook", "spreadsheet", "database"]),
});

export const websiteIntegrationSchema = z.object({
  id: idSchema("int"),
  name: nameText,
  purpose: bodyText.default(""),
});

export const briefSchema = z.object({
  goal: bodyText.default(""),
  audience: bodyText.default(""),
  tone: bodyText.default(""),
});

export const designSchema = z.object({
  style: bodyText.default(""),
  palette: z
    .array(
      z.object({
        role: z.enum(["primary", "secondary", "accent", "background", "text"]),
        hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "hex must look like #1a2b3c"),
      }),
    )
    .max(WEBSITE_LIMITS.maxPalette)
    .default([]),
  heading_font: z.string().max(60).default(""),
  body_font: z.string().max(60).default(""),
});

const stackSchema = z.object({
  rendering: z.enum(["static", "ssr", "spa"]).default("static"),
  cms: z.enum(["none", "headless", "builtin"]).default("none"),
  notes: bodyText.default(""),
});

const websiteObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("website"),
  brief: briefSchema.default({ goal: "", audience: "", tone: "" }),
  design: designSchema.default({ style: "", palette: [], heading_font: "", body_font: "" }),
  stack: stackSchema.default({ rendering: "static", cms: "none", notes: "" }),
  pages: z.array(websitePageSchema).max(WEBSITE_LIMITS.maxPages).default([]),
  sections: z.array(websiteSectionSchema).max(WEBSITE_LIMITS.maxSections).default([]),
  forms: z.array(websiteFormSchema).max(WEBSITE_LIMITS.maxForms).default([]),
  integrations: z.array(websiteIntegrationSchema).max(WEBSITE_LIMITS.maxIntegrations).default([]),
});

type WebsiteDoc = z.infer<typeof websiteObject>;

export function websiteIntegrityIssues(doc: WebsiteDoc): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const pageIds = idSet(doc.pages);

  for (const collection of WEBSITE_COLLECTIONS) {
    issues.push(...duplicateIdIssues(collection, doc[collection]));
  }

  const seenPaths = new Set<string>();
  doc.pages.forEach((page, index) => {
    if (seenPaths.has(page.path)) {
      issues.push({ path: ["pages", index, "path"], message: `duplicate path "${page.path}"` });
    }
    seenPaths.add(page.path);
  });
  if (doc.pages.length > 0 && !seenPaths.has("/")) {
    issues.push({ path: ["pages"], message: "a site needs a home page with path /" });
  }

  doc.sections.forEach((section, index) => {
    issues.push(...unknownRefIssues(["sections", index, "page_id"], section.page_id, pageIds, "page"));
    if (section.cta_target.startsWith("page_")) {
      issues.push(...unknownRefIssues(["sections", index, "cta_target"], section.cta_target, pageIds, "page"));
    }
  });
  doc.forms.forEach((form, index) => {
    issues.push(...unknownRefIssues(["forms", index, "placed_on"], form.placed_on, pageIds, "page"));
  });

  return issues;
}

export const websiteBlueprintSchema = websiteObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, websiteIntegrityIssues(doc));
});

export type WebsiteBlueprint = z.infer<typeof websiteBlueprintSchema>;
