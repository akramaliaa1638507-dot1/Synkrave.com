import { z } from "zod/v4";

/**
 * The blueprint contracts: the JSON shapes the app generates, stores and shows.
 * normalize.ts, validation.ts and the database CHECK on the jsonb blueprint columns
 * are all written against this file.
 *
 * There are three kinds of blueprint, one per template category:
 *
 *   - website     (blueprintSchema)            entities, APIs, pages, user flows.
 *                 This is the original shape and is deliberately UNCHANGED: it has no
 *                 `kind` field, and every blueprint stored before the other two kinds
 *                 existed is a website blueprint. A value with no `kind` is a website.
 *   - automation  (automationBlueprintSchema)  triggers, steps, integrations, data
 *                 objects, error handling. `kind: "automation"`.
 *   - agent       (agentBlueprintSchema)       role, instructions, tools, knowledge,
 *                 memory, workflows, guardrails, escalations, evaluation. `kind: "agent"`.
 *
 * All three are DESIGN DOCUMENTS only — Synkrave generates the blueprint, never the
 * running automation or agent.
 *
 * Every kind carries `app_name` and `schema_version`, which is all the database CHECK
 * (blueprintShapeCheck in index.ts) requires, so any of them can be stored in the same
 * jsonb columns.
 */

/** Stored in every blueprint as `schema_version`. Bump only when old rows can no longer satisfy the shape. */
export const BLUEPRINT_SCHEMA_VERSION = 1;

export const BLUEPRINT_LIMITS = {
  maxNameLength: 80,
  maxTextLength: 500,
  maxRouteLength: 200,
  maxEntities: 40,
  maxFieldsPerEntity: 60,
  maxApis: 120,
  maxPages: 40,
  maxUserFlows: 20,
  maxStepsPerFlow: 30,
} as const;

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const nameText = z.string().trim().min(1).max(BLUEPRINT_LIMITS.maxNameLength);
const bodyText = z.string().max(BLUEPRINT_LIMITS.maxTextLength);
const routeText = z.string().min(1).max(BLUEPRINT_LIMITS.maxRouteLength);
const stepText = z.string().min(1).max(BLUEPRINT_LIMITS.maxTextLength);

/* -------------------------------------------------------------------------- */
/* Kind 1: website blueprint (the original shape, unchanged)                  */
/* -------------------------------------------------------------------------- */

export const blueprintFieldSchema = z.object({
  name: nameText,
  type: nameText,
  required: z.boolean().default(true),
});

export const blueprintEntitySchema = z.object({
  name: nameText,
  fields: z.array(blueprintFieldSchema).max(BLUEPRINT_LIMITS.maxFieldsPerEntity).default([]),
});

export const blueprintApiSchema = z.object({
  method: z.enum(HTTP_METHODS),
  route: routeText,
  description: bodyText.default(""),
});

export const blueprintPageSchema = z.object({
  name: nameText,
  route: routeText.optional(),
  description: bodyText.default(""),
});

export const blueprintUserFlowSchema = z.object({
  name: nameText,
  steps: z.array(stepText).max(BLUEPRINT_LIMITS.maxStepsPerFlow).default([]),
});

export const blueprintSchema = z.object({
  schema_version: z.number().int().positive().default(BLUEPRINT_SCHEMA_VERSION),
  app_name: nameText,
  entities: z.array(blueprintEntitySchema).max(BLUEPRINT_LIMITS.maxEntities).default([]),
  apis: z.array(blueprintApiSchema).max(BLUEPRINT_LIMITS.maxApis).default([]),
  pages: z.array(blueprintPageSchema).max(BLUEPRINT_LIMITS.maxPages).default([]),
  user_flows: z.array(blueprintUserFlowSchema).max(BLUEPRINT_LIMITS.maxUserFlows).default([]),
});

export type Blueprint = z.infer<typeof blueprintSchema>;
export type BlueprintField = z.infer<typeof blueprintFieldSchema>;
export type BlueprintEntity = z.infer<typeof blueprintEntitySchema>;
export type BlueprintApi = z.infer<typeof blueprintApiSchema>;
export type BlueprintPage = z.infer<typeof blueprintPageSchema>;
export type BlueprintUserFlow = z.infer<typeof blueprintUserFlowSchema>;

/* -------------------------------------------------------------------------- */
/* Kind 2: AI automation blueprint                                            */
/* -------------------------------------------------------------------------- */

export const AUTOMATION_LIMITS = {
  maxTriggers: 10,
  maxSteps: 40,
  maxIntegrations: 20,
  maxDataObjects: 20,
  maxErrorRules: 20,
  maxMonitoring: 15,
  maxStepIo: 15,
  maxShortText: 80,
} as const;

/** What starts the automation. */
export const AUTOMATION_TRIGGER_TYPES = ["schedule", "webhook", "app_event", "email", "form", "manual"] as const;

/** What a step does. `ai` is a step that calls a language model; `approval` waits for a person. */
export const AUTOMATION_STEP_TYPES = [
  "action",
  "ai",
  "condition",
  "loop",
  "delay",
  "approval",
  "transform",
] as const;

const shortText = z.string().max(AUTOMATION_LIMITS.maxShortText);
const stepIoList = z.array(z.string().min(1).max(AUTOMATION_LIMITS.maxShortText)).max(AUTOMATION_LIMITS.maxStepIo);

export const automationTriggerSchema = z.object({
  name: nameText,
  type: z.enum(AUTOMATION_TRIGGER_TYPES),
  description: bodyText.default(""),
});

export const automationStepSchema = z.object({
  /** Short stable slug other parts of the blueprint can refer to, e.g. "check_stock". */
  id: nameText,
  name: nameText,
  type: z.enum(AUTOMATION_STEP_TYPES),
  /** The app or service this step uses, e.g. "Slack", "Gmail". Empty when the step uses none. */
  tool: shortText.default(""),
  description: bodyText.default(""),
  inputs: stepIoList.default([]),
  outputs: stepIoList.default([]),
  /** What happens if this step fails. Empty means "use the automation-level error handling". */
  on_error: bodyText.default(""),
});

export const automationIntegrationSchema = z.object({
  name: nameText,
  purpose: bodyText.default(""),
  /** How the connection is authorised, e.g. "OAuth", "API key". */
  auth: shortText.default(""),
});

export const automationErrorRuleSchema = z.object({
  scenario: stepText,
  strategy: stepText,
});

export const automationBlueprintSchema = z.object({
  schema_version: z.number().int().positive().default(BLUEPRINT_SCHEMA_VERSION),
  kind: z.literal("automation"),
  app_name: nameText,
  summary: bodyText.default(""),
  triggers: z.array(automationTriggerSchema).max(AUTOMATION_LIMITS.maxTriggers).default([]),
  steps: z.array(automationStepSchema).max(AUTOMATION_LIMITS.maxSteps).default([]),
  integrations: z.array(automationIntegrationSchema).max(AUTOMATION_LIMITS.maxIntegrations).default([]),
  /** The records the automation reads and writes, in the same name/fields form as website entities. */
  data_objects: z.array(blueprintEntitySchema).max(AUTOMATION_LIMITS.maxDataObjects).default([]),
  error_handling: z.array(automationErrorRuleSchema).max(AUTOMATION_LIMITS.maxErrorRules).default([]),
  /** What to watch once it runs: success metrics, alerts, logs. */
  monitoring: z.array(stepText).max(AUTOMATION_LIMITS.maxMonitoring).default([]),
});

export type AutomationBlueprint = z.infer<typeof automationBlueprintSchema>;
export type AutomationTrigger = z.infer<typeof automationTriggerSchema>;
export type AutomationStep = z.infer<typeof automationStepSchema>;
export type AutomationIntegration = z.infer<typeof automationIntegrationSchema>;
export type AutomationErrorRule = z.infer<typeof automationErrorRuleSchema>;

/* -------------------------------------------------------------------------- */
/* Kind 3: AI agent blueprint                                                 */
/* -------------------------------------------------------------------------- */

export const AGENT_LIMITS = {
  maxInstructionLength: 2000,
  maxToneLength: 200,
  maxTools: 30,
  maxToolInputs: 20,
  maxKnowledgeSources: 15,
  maxMemory: 10,
  maxWorkflows: 15,
  maxGuardrails: 25,
  maxEscalations: 15,
  maxEvaluations: 25,
  maxChannels: 10,
} as const;

/** `read` tools only look things up; `write` tools change something in the outside world. */
export const AGENT_TOOL_ACCESS = ["read", "write"] as const;
export const AGENT_KNOWLEDGE_TYPES = ["documents", "database", "api", "website"] as const;
export const AGENT_MEMORY_SCOPES = ["short_term", "long_term", "per_user"] as const;

export const agentToolSchema = z.object({
  name: nameText,
  description: bodyText.default(""),
  access: z.enum(AGENT_TOOL_ACCESS),
  inputs: z.array(blueprintFieldSchema).max(AGENT_LIMITS.maxToolInputs).default([]),
});

export const agentKnowledgeSourceSchema = z.object({
  name: nameText,
  type: z.enum(AGENT_KNOWLEDGE_TYPES),
  description: bodyText.default(""),
});

export const agentMemorySchema = z.object({
  name: nameText,
  scope: z.enum(AGENT_MEMORY_SCOPES),
  description: bodyText.default(""),
});

export const agentGuardrailSchema = z.object({
  rule: stepText,
  /** What the agent does when the rule applies, e.g. "Refuse and offer a human handoff". */
  response: stepText,
});

export const agentEscalationSchema = z.object({
  condition: stepText,
  handoff_to: nameText,
});

export const agentEvaluationSchema = z.object({
  scenario: stepText,
  expected_behavior: stepText,
});

export const agentBlueprintSchema = z.object({
  schema_version: z.number().int().positive().default(BLUEPRINT_SCHEMA_VERSION),
  kind: z.literal("agent"),
  app_name: nameText,
  /** One or two sentences: who the agent is and what it is for. */
  role: bodyText.min(1),
  /** The outline of the agent's system prompt: behaviour, boundaries, how it should decide. */
  instructions: z.string().min(1).max(AGENT_LIMITS.maxInstructionLength),
  tone: z.string().max(AGENT_LIMITS.maxToneLength).default(""),
  channels: z.array(nameText).max(AGENT_LIMITS.maxChannels).default([]),
  tools: z.array(agentToolSchema).max(AGENT_LIMITS.maxTools).default([]),
  knowledge_sources: z.array(agentKnowledgeSourceSchema).max(AGENT_LIMITS.maxKnowledgeSources).default([]),
  memory: z.array(agentMemorySchema).max(AGENT_LIMITS.maxMemory).default([]),
  /** Conversation or task flows, in the same name/steps form as website user flows. */
  workflows: z.array(blueprintUserFlowSchema).max(AGENT_LIMITS.maxWorkflows).default([]),
  guardrails: z.array(agentGuardrailSchema).max(AGENT_LIMITS.maxGuardrails).default([]),
  escalations: z.array(agentEscalationSchema).max(AGENT_LIMITS.maxEscalations).default([]),
  /** Test scenarios a builder can use to check the agent behaves as designed. */
  evaluation: z.array(agentEvaluationSchema).max(AGENT_LIMITS.maxEvaluations).default([]),
});

export type AgentBlueprint = z.infer<typeof agentBlueprintSchema>;
export type AgentTool = z.infer<typeof agentToolSchema>;
export type AgentKnowledgeSource = z.infer<typeof agentKnowledgeSourceSchema>;
export type AgentMemory = z.infer<typeof agentMemorySchema>;
export type AgentGuardrail = z.infer<typeof agentGuardrailSchema>;
export type AgentEscalation = z.infer<typeof agentEscalationSchema>;
export type AgentEvaluation = z.infer<typeof agentEvaluationSchema>;

/* -------------------------------------------------------------------------- */
/* Telling the kinds apart                                                    */
/* -------------------------------------------------------------------------- */

export const BLUEPRINT_KINDS = ["website", "automation", "agent"] as const;
export type BlueprintKind = (typeof BLUEPRINT_KINDS)[number];

/** Any stored or generated blueprint, of any kind. */
export const anyBlueprintSchema = z.union([automationBlueprintSchema, agentBlueprintSchema, blueprintSchema]);
export type AnyBlueprint = z.infer<typeof anyBlueprintSchema>;

/**
 * Which kind a raw value is. Anything without `kind: "automation"` or `kind: "agent"` is a
 * website blueprint — that is every blueprint stored before the other kinds existed.
 */
export function blueprintKindOf(value: unknown): BlueprintKind {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const kind = (value as { kind?: unknown }).kind;
    if (kind === "automation" || kind === "agent") {
      return kind;
    }
  }
  return "website";
}
