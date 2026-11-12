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
  longText,
  nameText,
  optionalRef,
  unknownRefIssues,
  type IntegrityIssue,
} from "./blueprint-common";

/**
 * Agent blueprint: who the agent is, what it can do, and where it must stop.
 *
 * Tools, guardrails, workflows and handoffs are separate collections that reference each
 * other by id. Tightening a rule or swapping a tool is therefore a one-item edit. Every tool
 * declares its side effect, and an irreversible tool must require approval, so the safety
 * posture is part of the contract and not something the chat editor can quietly drop.
 */

export const AGENT_TOOL_KINDS = ["api", "database", "search", "code", "email", "calendar", "file", "handoff", "other"] as const;
export const AGENT_CHANNEL_TYPES = ["web_chat", "whatsapp", "slack", "email", "voice", "sms", "api"] as const;

export const AGENT_LIMITS = {
  maxTools: 30,
  maxKnowledge: 20,
  maxGuardrails: 40,
  maxWorkflows: 20,
  maxHandoffs: 15,
  maxChannels: 8,
  maxEvalCases: 30,
  maxToolInputs: 20,
  maxWorkflowSteps: 20,
  maxRemember: 20,
} as const;

export const AGENT_COLLECTIONS = [
  "tools", "knowledge", "guardrails", "workflows", "handoffs", "channels", "eval_cases",
] as const;
export const AGENT_OBJECT_FIELDS = ["profile", "memory"] as const;

export const agentToolSchema = z.object({
  id: idSchema("tool"),
  name: nameText,
  /** When the agent should use it. This is what the model reads to choose the tool. */
  description: z.string().min(1).max(KIND_LIMITS.maxTextLength),
  kind: z.enum(AGENT_TOOL_KINDS),
  inputs: z
    .array(
      z.object({
        name: nameText,
        type: nameText.default("string"),
        required: z.boolean().default(true),
        description: bodyText.default(""),
      }),
    )
    .max(AGENT_LIMITS.maxToolInputs)
    .default([]),
  side_effect: z.enum(["read_only", "writes", "irreversible"]).default("read_only"),
  needs_approval: z.boolean().default(false),
});

export const agentKnowledgeSchema = z.object({
  id: idSchema("kb"),
  name: nameText,
  type: z.enum(["documents", "website", "database", "faq", "api"]),
  description: bodyText.default(""),
});

export const agentGuardrailSchema = z.object({
  id: idSchema("rule"),
  type: z.enum(["scope", "safety", "privacy", "tone", "action_limit", "escalation"]),
  rule: z.string().min(1).max(KIND_LIMITS.maxTextLength),
  severity: z.enum(["block", "warn"]).default("block"),
  tool_ids: z.array(idSchema("tool")).max(10).default([]),
});

export const agentWorkflowSchema = z.object({
  id: idSchema("flow"),
  name: nameText,
  /** The situation that starts this workflow. */
  when: bodyText.default(""),
  steps: z
    .array(z.object({ instruction: z.string().min(1).max(KIND_LIMITS.maxTextLength), tool_id: optionalRef }))
    .max(AGENT_LIMITS.maxWorkflowSteps)
    .default([]),
});

export const agentHandoffSchema = z.object({
  id: idSchema("ho"),
  name: nameText,
  condition: z.string().min(1).max(KIND_LIMITS.maxTextLength),
  target: z.enum(["human", "agent", "ticket", "email"]),
  target_name: z.string().max(KIND_LIMITS.maxLabelLength).default(""),
  message: bodyText.default(""),
});

export const agentChannelSchema = z.object({
  id: idSchema("ch"),
  type: z.enum(AGENT_CHANNEL_TYPES),
  notes: bodyText.default(""),
});

export const agentEvalCaseSchema = z.object({
  id: idSchema("eval"),
  scenario: z.string().min(1).max(KIND_LIMITS.maxTextLength),
  expected: z.string().min(1).max(KIND_LIMITS.maxTextLength),
});

const profileSchema = z.object({
  role: z.string().max(KIND_LIMITS.maxLabelLength).default(""),
  goal: bodyText.default(""),
  tone: bodyText.default(""),
  system_prompt: longText.default(""),
});

const memorySchema = z.object({
  short_term: z.enum(["none", "window", "summary"]).default("window"),
  long_term: z.enum(["none", "per_user", "shared"]).default("none"),
  remember: z.array(labelText).max(AGENT_LIMITS.maxRemember).default([]),
});

const agentObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("agent"),
  profile: profileSchema.default({ role: "", goal: "", tone: "", system_prompt: "" }),
  memory: memorySchema.default({ short_term: "window", long_term: "none", remember: [] }),
  tools: z.array(agentToolSchema).max(AGENT_LIMITS.maxTools).default([]),
  knowledge: z.array(agentKnowledgeSchema).max(AGENT_LIMITS.maxKnowledge).default([]),
  guardrails: z.array(agentGuardrailSchema).max(AGENT_LIMITS.maxGuardrails).default([]),
  workflows: z.array(agentWorkflowSchema).max(AGENT_LIMITS.maxWorkflows).default([]),
  handoffs: z.array(agentHandoffSchema).max(AGENT_LIMITS.maxHandoffs).default([]),
  channels: z.array(agentChannelSchema).max(AGENT_LIMITS.maxChannels).default([]),
  eval_cases: z.array(agentEvalCaseSchema).max(AGENT_LIMITS.maxEvalCases).default([]),
});

type AgentDoc = z.infer<typeof agentObject>;

export function agentIntegrityIssues(doc: AgentDoc): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const toolIds = idSet(doc.tools);

  for (const collection of AGENT_COLLECTIONS) {
    issues.push(...duplicateIdIssues(collection, doc[collection]));
  }

  doc.tools.forEach((tool, index) => {
    if (tool.side_effect === "irreversible" && !tool.needs_approval) {
      issues.push({ path: ["tools", index, "needs_approval"], message: "irreversible tools must require approval" });
    }
  });
  doc.guardrails.forEach((rule, index) => {
    rule.tool_ids.forEach((toolId, toolIndex) => {
      issues.push(...unknownRefIssues(["guardrails", index, "tool_ids", toolIndex], toolId, toolIds, "tool"));
    });
  });
  doc.workflows.forEach((workflow, index) => {
    workflow.steps.forEach((step, stepIndex) => {
      issues.push(...unknownRefIssues(["workflows", index, "steps", stepIndex, "tool_id"], step.tool_id, toolIds, "tool"));
    });
  });

  return issues;
}

export const agentBlueprintSchema = agentObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, agentIntegrityIssues(doc));
});

export type AgentBlueprint = z.infer<typeof agentBlueprintSchema>;
