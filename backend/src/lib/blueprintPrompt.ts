import { BLUEPRINT_LIMITS, HTTP_METHODS } from "../db";

/**
 * Everything that shapes what the model produces for a generation. Kept apart from
 * lib/anthropic.ts so the prompt and tool schema can be read, reviewed, and tuned without
 * touching the code that actually calls the API.
 */

export const BLUEPRINT_TOOL_NAME = "emit_blueprint";

export const BLUEPRINT_SYSTEM_PROMPT = `You are Synkrave's blueprint generation engine.

Given a plain-language description of a business or app idea, design a complete, practical
backend blueprint for it: the data entities and fields it needs, the REST API endpoints that
operate on them, the app's pages or screens, and the core user flows connecting everything
together.

Rules:
- Be concrete and specific to what was actually described. Do not return generic placeholder
  content ("Entity1", "field1") — name things the way a real engineer building this app would.
- Every entity needs at least one field beyond an id. Every API route operates on a named entity.
- Keep the design proportional to the request: a simple idea gets a simple blueprint, not a
  padded one.
- Call the ${BLUEPRINT_TOOL_NAME} tool exactly once with the finished blueprint. Never respond
  in plain text, and never call any other tool.`;

/**
 * JSON Schema for the tool's input, deliberately mirroring the limits in
 * src/db/schema/blueprint.ts (BLUEPRINT_LIMITS) so an oversized response is rejected by the
 * API call itself, not just by the zod check that runs afterward.
 *
 * Not typed against the Anthropic SDK's own `Tool` type here — that keeps a future SDK type
 * rename from breaking this file. TypeScript still checks it structurally at the one place it's
 * actually used, in lib/anthropic.ts's `tools: [BLUEPRINT_TOOL]`.
 */
export const BLUEPRINT_TOOL = {
  name: BLUEPRINT_TOOL_NAME,
  description:
    "Emit the finished application blueprint. Call this exactly once, after fully thinking " +
    "through the entities, APIs, pages and user flows the request needs.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["app_name", "entities", "apis", "pages", "user_flows"],
    properties: {
      app_name: {
        type: "string",
        minLength: 1,
        maxLength: BLUEPRINT_LIMITS.maxNameLength,
      },
      entities: {
        type: "array",
        maxItems: BLUEPRINT_LIMITS.maxEntities,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "fields"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxNameLength },
            fields: {
              type: "array",
              maxItems: BLUEPRINT_LIMITS.maxFieldsPerEntity,
              items: {
                type: "object",
                additionalProperties: false,
                required: ["name", "type", "required"],
                properties: {
                  name: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxNameLength },
                  type: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxNameLength },
                  required: { type: "boolean" },
                },
              },
            },
          },
        },
      },
      apis: {
        type: "array",
        maxItems: BLUEPRINT_LIMITS.maxApis,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["method", "route", "description"],
          properties: {
            method: { type: "string", enum: [...HTTP_METHODS] },
            route: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxRouteLength },
            description: { type: "string", maxLength: BLUEPRINT_LIMITS.maxTextLength },
          },
        },
      },
      pages: {
        type: "array",
        maxItems: BLUEPRINT_LIMITS.maxPages,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "description"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxNameLength },
            route: { type: "string", maxLength: BLUEPRINT_LIMITS.maxRouteLength },
            description: { type: "string", maxLength: BLUEPRINT_LIMITS.maxTextLength },
          },
        },
      },
      user_flows: {
        type: "array",
        maxItems: BLUEPRINT_LIMITS.maxUserFlows,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "steps"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxNameLength },
            steps: {
              type: "array",
              maxItems: BLUEPRINT_LIMITS.maxStepsPerFlow,
              items: { type: "string", minLength: 1, maxLength: BLUEPRINT_LIMITS.maxTextLength },
            },
          },
        },
      },
    },
  },
};
