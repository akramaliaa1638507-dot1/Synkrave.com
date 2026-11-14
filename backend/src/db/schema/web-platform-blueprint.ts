import { z } from "zod/v4";
import { addIntegrityIssues, blueprintBaseShape, bodyText, type IntegrityIssue } from "./blueprint-common";
import { APP_LIMITS, appEndpointSchema, appIntegrityIssues, appModelSchema } from "./app-blueprint";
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
 * Web platform blueprint: a Next.js website where people sign in and use stored data, served by
 * ONE Node.js Express backend. There is no mobile app, so there are no screens and no blocks.
 *
 * It is the website blueprint (pages, sections, forms) plus the data half of the app blueprint
 * (models, endpoints), built from the same item schemas the way website_app is. Every id prefix
 * (page_, sec_, form_, model_, api_, int_) means the same thing here as there, and a patch aimed at
 * a collection works the same way.
 */

export const WEB_PLATFORM_LIMITS = {
  maxPages: WEBSITE_LIMITS.maxPages,
  maxSections: WEBSITE_LIMITS.maxSections,
  maxForms: WEBSITE_LIMITS.maxForms,
  maxModels: APP_LIMITS.maxModels,
  maxEndpoints: APP_LIMITS.maxEndpoints,
  maxIntegrations: APP_LIMITS.maxIntegrations,
} as const;

/** Top-level collections and singleton objects. The patch layer reads these lists. */
export const WEB_PLATFORM_COLLECTIONS = ["pages", "sections", "forms", "models", "endpoints", "integrations"] as const;
export const WEB_PLATFORM_OBJECT_FIELDS = ["brief", "design", "stack"] as const;

export const webPlatformStackSchema = z.object({
  web: z.enum(["nextjs"]).default("nextjs"),
  web_rendering: z.enum(["static", "ssr", "spa"]).default("ssr"),
  backend: z.enum(["node_express"]).default("node_express"),
  login: z.enum(["none", "email", "social", "phone"]).default("email"),
  notes: bodyText.default(""),
});

const webPlatformObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("web_platform"),
  brief: briefSchema.default({ goal: "", audience: "", tone: "" }),
  design: designSchema.default({ style: "", palette: [], heading_font: "", body_font: "" }),
  stack: webPlatformStackSchema.default({
    web: "nextjs",
    web_rendering: "ssr",
    backend: "node_express",
    login: "email",
    notes: "",
  }),
  pages: z.array(websitePageSchema).max(WEB_PLATFORM_LIMITS.maxPages).default([]),
  sections: z.array(websiteSectionSchema).max(WEB_PLATFORM_LIMITS.maxSections).default([]),
  forms: z.array(websiteFormSchema).max(WEB_PLATFORM_LIMITS.maxForms).default([]),
  models: z.array(appModelSchema).max(WEB_PLATFORM_LIMITS.maxModels).default([]),
  endpoints: z.array(appEndpointSchema).max(WEB_PLATFORM_LIMITS.maxEndpoints).default([]),
  integrations: z.array(websiteIntegrationSchema).max(WEB_PLATFORM_LIMITS.maxIntegrations).default([]),
});

type WebPlatformDoc = z.infer<typeof webPlatformObject>;

export function webPlatformIntegrityIssues(doc: WebPlatformDoc): IntegrityIssue[] {
  return [
    // The website half: unique page ids and paths, a home page, section and form references.
    ...websiteIntegrityIssues({ ...doc, kind: "website", stack: { rendering: "static", cms: "none", notes: "" } }),
    // The data half: unique model and endpoint ids, endpoint model references, duplicate endpoints.
    // There are no screens or blocks here, so those checks have nothing to look at.
    ...appIntegrityIssues({ screens: [], blocks: [], models: doc.models, endpoints: doc.endpoints }),
  ];
}

export const webPlatformBlueprintSchema = webPlatformObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, webPlatformIntegrityIssues(doc));
});

export type WebPlatformBlueprint = z.infer<typeof webPlatformBlueprintSchema>;
