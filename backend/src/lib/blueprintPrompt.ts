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
} as const;
