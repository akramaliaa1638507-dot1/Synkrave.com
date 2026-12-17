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
import { briefSchema, designSchema, websiteIntegrationSchema } from "./website-blueprint";

/**
 * App blueprint: a mobile app built with React Native (Expo), screen by screen, with the data and
 * the API it talks to. The API is one Node.js Express backend. This is a plan, not code.
 *
 * Blocks are a top-level collection that points at a screen (`screen_id`), exactly like website
 * sections point at a page, so the chat editor can change one block with one small op. Block order
 * within a screen is array order. Tabs and stacks are derived from `screens[].nav` and screen order.
 */

export const APP_BLOCK_TYPES = [
  "header",
  "list",
  "detail",
  "form",
  "gallery",
  "map",
  "chat",
  "feed",
  "profile",
  "settings",
  "search",
  "cart",
  "calendar",
  "stats",
  "media",
  "empty_state",
  "content",
] as const;

export const APP_FIELD_TYPES = ["string", "text", "number", "boolean", "date", "datetime", "enum", "reference", "image", "json"] as const;

export const APP_LIMITS = {
  maxScreens: 40,
  maxBlocks: 250,
  maxModels: 30,
  maxEndpoints: 80,
  maxIntegrations: 20,
  maxFields: 30,
} as const;

/** Top-level collections and singleton objects. The patch layer reads these lists. */
export const APP_COLLECTIONS = ["screens", "blocks", "models", "endpoints", "integrations"] as const;
export const APP_OBJECT_FIELDS = ["brief", "design", "stack"] as const;

export const appScreenSchema = z.object({
  id: idSchema("screen"),
  name: nameText,
  /** The route inside the app, like / or /orders or /orders/detail. */
  route: z
    .string()
    .max(KIND_LIMITS.maxPathLength)
    .regex(/^\/[a-z0-9\-/_]*$/, "route must start with / and use lowercase letters, numbers, -, _ and /"),
  title: labelText,
  purpose: bodyText.default(""),
  nav: z.enum(["tab", "stack", "modal"]).default("stack"),
  requires_login: z.boolean().default(false),
});

export const appBlockSchema = z.object({
  id: idSchema("blk"),
  screen_id: idSchema("screen"),
  type: z.enum(APP_BLOCK_TYPES),
  heading: z.string().max(KIND_LIMITS.maxLabelLength).default(""),
  body: bodyText.default(""),
  action_label: z.string().max(60).default(""),
  /** A screen id (`screen_checkout`) or an external URL. */
  action_target: z.string().max(KIND_LIMITS.maxPathLength).default(""),
  /** The data model that feeds this block. Empty when the block shows fixed content. */
  data_model: optionalRef,
  items: z
    .array(z.object({ title: labelText, description: bodyText.default("") }))
    .max(KIND_LIMITS.maxNestedItems)
    .default([]),
});

export const appModelSchema = z.object({
  id: idSchema("model"),
  name: nameText,
  purpose: bodyText.default(""),
  fields: z
    .array(
      z.object({
        name: nameText,
        type: z.enum(APP_FIELD_TYPES),
        required: z.boolean().default(true),
      }),
    )
    .max(APP_LIMITS.maxFields)
    .default([]),
});

export const appEndpointSchema = z.object({
  id: idSchema("api"),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  /** The path on the Express backend, like /api/orders or /api/orders/:id. */
  path: z
    .string()
    .max(KIND_LIMITS.maxPathLength)
    .regex(/^\/[a-zA-Z0-9\-/_:]*$/, "path must start with / and use letters, numbers, -, _, : and /"),
  purpose: bodyText.default(""),
  model_id: optionalRef,
  auth: z.enum(["public", "user", "admin"]).default("user"),
});

export const appStackSchema = z.object({
  client: z.enum(["react_native_expo"]).default("react_native_expo"),
  backend: z.enum(["node_express"]).default("node_express"),
  platforms: z
    .array(z.enum(["ios", "android"]))
    .min(1)
    .max(2)
    .default(["ios", "android"]),
  login: z.enum(["none", "email", "social", "phone"]).default("email"),
  notes: bodyText.default(""),
});

const appObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("app"),
  brief: briefSchema.default({ goal: "", audience: "", tone: "" }),
  design: designSchema.default({ style: "", palette: [], heading_font: "", body_font: "" }),
  stack: appStackSchema.default({
    client: "react_native_expo",
    backend: "node_express",
    platforms: ["ios", "android"],
    login: "email",
    notes: "",
  }),
  screens: z.array(appScreenSchema).max(APP_LIMITS.maxScreens).default([]),
  blocks: z.array(appBlockSchema).max(APP_LIMITS.maxBlocks).default([]),
  models: z.array(appModelSchema).max(APP_LIMITS.maxModels).default([]),
  endpoints: z.array(appEndpointSchema).max(APP_LIMITS.maxEndpoints).default([]),
  integrations: z.array(websiteIntegrationSchema).max(APP_LIMITS.maxIntegrations).default([]),
});

type AppDoc = z.infer<typeof appObject>;

/**
 * The app side of the reference checks (screens, blocks, models, endpoints). The website+app
 * blueprint runs this same function on its own document, so both kinds agree on what a broken
 * reference is.
 */
export function appIntegrityIssues(doc: {
  screens: AppDoc["screens"];
  blocks: AppDoc["blocks"];
  models: AppDoc["models"];
  endpoints: AppDoc["endpoints"];
}): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const screenIds = idSet(doc.screens);
  const modelIds = idSet(doc.models);

  for (const collection of ["screens", "blocks", "models", "endpoints"] as const) {
    issues.push(...duplicateIdIssues(collection, doc[collection]));
  }

  const seenRoutes = new Set<string>();
  doc.screens.forEach((screen, index) => {
    if (seenRoutes.has(screen.route)) {
      issues.push({ path: ["screens", index, "route"], message: `duplicate route "${screen.route}"` });
    }
    seenRoutes.add(screen.route);
  });
  if (doc.screens.length > 0 && !seenRoutes.has("/")) {
    issues.push({ path: ["screens"], message: "an app needs a home screen with route /" });
  }

  doc.blocks.forEach((block, index) => {
    issues.push(...unknownRefIssues(["blocks", index, "screen_id"], block.screen_id, screenIds, "screen"));
    issues.push(...unknownRefIssues(["blocks", index, "data_model"], block.data_model, modelIds, "model"));
    if (block.action_target.startsWith("screen_")) {
      issues.push(...unknownRefIssues(["blocks", index, "action_target"], block.action_target, screenIds, "screen"));
    }
  });

  const seenEndpoints = new Set<string>();
  doc.endpoints.forEach((endpoint, index) => {
    issues.push(...unknownRefIssues(["endpoints", index, "model_id"], endpoint.model_id, modelIds, "model"));
    const key = `${endpoint.method} ${endpoint.path}`;
    if (seenEndpoints.has(key)) {
      issues.push({ path: ["endpoints", index, "path"], message: `duplicate endpoint "${key}"` });
    }
    seenEndpoints.add(key);
  });

  return issues;
}

export const appBlueprintSchema = appObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, [...appIntegrityIssues(doc), ...duplicateIdIssues("integrations", doc.integrations)]);
});

export type AppBlueprint = z.infer<typeof appBlueprintSchema>;
