import { z } from "zod/v4";
import {
  addIntegrityIssues,
  blueprintBaseShape,
  bodyText,
  duplicateIdIssues,
  type IntegrityIssue,
} from "./blueprint-common";
import {
  APP_LIMITS,
  appBlockSchema,
  appEndpointSchema,
  appIntegrityIssues,
  appModelSchema,
  appScreenSchema,
} from "./app-blueprint";
import {
  WEBSITE_LIMITS,
  briefSchema,
  designSchema,
  websiteFormSchema,
  websiteIntegrationSchema,
  websiteIntegrityIssues,
  websitePageSchema,
  websiteSectionSchema,
} from "./website-blueprint";

/**
 * Website + App blueprint: one product with two front ends. A Next.js website (pages and sections)
 * and a React Native (Expo) app (screens and blocks) that both talk to ONE Node.js Express backend,
 * so `models` and `endpoints` exist once and are shared.
 *
 * It reuses the item schemas of the website and app blueprints, so every id prefix (page_, sec_,
 * form_, screen_, blk_, model_, api_, int_) means the same thing here as there, and a patch aimed at
 * a collection works the same way.
 */

export const WEBSITE_APP_LIMITS = {
  maxPages: WEBSITE_LIMITS.maxPages,
  maxSections: WEBSITE_LIMITS.maxSections,
  maxForms: WEBSITE_LIMITS.maxForms,
  maxScreens: APP_LIMITS.maxScreens,
  maxBlocks: APP_LIMITS.maxBlocks,
  maxModels: APP_LIMITS.maxModels,
  maxEndpoints: APP_LIMITS.maxEndpoints,
  maxIntegrations: APP_LIMITS.maxIntegrations,
} as const;

/** Top-level collections and singleton objects. The patch layer reads these lists. */
export const WEBSITE_APP_COLLECTIONS = [
  "pages", "sections", "forms", "screens", "blocks", "models", "endpoints", "integrations",
] as const;
export const WEBSITE_APP_OBJECT_FIELDS = ["brief", "design", "stack"] as const;

export const websiteAppStackSchema = z.object({
  web: z.enum(["nextjs"]).default("nextjs"),
  web_rendering: z.enum(["static", "ssr", "spa"]).default("ssr"),
  app: z.enum(["react_native_expo"]).default("react_native_expo"),
  backend: z.enum(["node_express"]).default("node_express"),
  platforms: z.array(z.enum(["ios", "android"])).min(1).max(2).default(["ios", "android"]),
  login: z.enum(["none", "email", "social", "phone"]).default("email"),
  notes: bodyText.default(""),
});

const websiteAppObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("website_app"),
  brief: briefSchema.default({ goal: "", audience: "", tone: "" }),
  design: designSchema.default({ style: "", palette: [], heading_font: "", body_font: "" }),
  stack: websiteAppStackSchema.default({
    web: "nextjs",
    web_rendering: "ssr",
    app: "react_native_expo",
    backend: "node_express",
    platforms: ["ios", "android"],
    login: "email",
    notes: "",
  }),
  pages: z.array(websitePageSchema).max(WEBSITE_APP_LIMITS.maxPages).default([]),
  sections: z.array(websiteSectionSchema).max(WEBSITE_APP_LIMITS.maxSections).default([]),
  forms: z.array(websiteFormSchema).max(WEBSITE_APP_LIMITS.maxForms).default([]),
  screens: z.array(appScreenSchema).max(WEBSITE_APP_LIMITS.maxScreens).default([]),
  blocks: z.array(appBlockSchema).max(WEBSITE_APP_LIMITS.maxBlocks).default([]),
  models: z.array(appModelSchema).max(WEBSITE_APP_LIMITS.maxModels).default([]),
  endpoints: z.array(appEndpointSchema).max(WEBSITE_APP_LIMITS.maxEndpoints).default([]),
  integrations: z.array(websiteIntegrationSchema).max(WEBSITE_APP_LIMITS.maxIntegrations).default([]),
});

type WebsiteAppDoc = z.infer<typeof websiteAppObject>;

export function websiteAppIntegrityIssues(doc: WebsiteAppDoc): IntegrityIssue[] {
  return [
    // The website half: unique page ids and paths, a home page, section and form references.
    ...websiteIntegrityIssues({ ...doc, kind: "website", stack: { rendering: "static", cms: "none", notes: "" } }),
    // The app half: screens, blocks, models and endpoints.
    ...appIntegrityIssues(doc),
    ...duplicateIdIssues("integrations", doc.integrations),
  ];
}

export const websiteAppBlueprintSchema = websiteAppObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, websiteAppIntegrityIssues(doc));
});

export type WebsiteAppBlueprint = z.infer<typeof websiteAppBlueprintSchema>;
