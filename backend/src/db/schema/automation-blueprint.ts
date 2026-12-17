import { z } from "zod/v4";
import {
  KIND_LIMITS,
  addIntegrityIssues,
  blueprintBaseShape,
  bodyText,
  duplicateIdIssues,
  idSchema,
  idSet,
  keyValueSchema,
  nameText,
  optionalRef,
  unknownRefIssues,
  type IntegrityIssue,
} from "./blueprint-common";

/**
 * Automation blueprint: triggers, then a graph of steps.
 *
 * Steps are a flat collection linked by id. `next` is the default path, `branches` are the
 * extra paths for condition and loop steps. Inserting a step into a flow is two small ops
 * (add the step, repoint one `next`), not a rewrite of a nested tree.
 * Values never hold secrets: credentials are named in `variables` (kind "secret") and
 * referenced from step inputs as `{{var_name}}`. Step outputs are referenced as
 * `{{step_id.field}}`.
 */

export const AUTOMATION_TRIGGER_TYPES = [
  "webhook",
  "schedule",
  "app_event",
  "form_submission",
  "email_received",
  "manual",
  "database_change",
] as const;

export const AUTOMATION_STEP_TYPES = [
  "action",
  "transform",
  "condition",
  "loop",
  "delay",
  "approval",
  "ai_task",
  "notify",
  "stop",
] as const;

export const AUTOMATION_LIMITS = {
  maxTriggers: 10,
  maxSteps: 80,
  maxIntegrations: 20,
  maxErrorPolicies: 40,
  maxVariables: 40,
  maxBranches: 10,
} as const;

export const AUTOMATION_COLLECTIONS = ["triggers", "steps", "integrations", "error_policies", "variables"] as const;
export const AUTOMATION_OBJECT_FIELDS = ["brief"] as const;

export const automationTriggerSchema = z.object({
  id: idSchema("trg"),
  name: nameText,
  type: z.enum(AUTOMATION_TRIGGER_TYPES),
  app: z.string().max(KIND_LIMITS.maxNameLength).default(""),
  description: bodyText.default(""),
  settings: z.array(keyValueSchema).max(KIND_LIMITS.maxKeyValuePairs).default([]),
  /** The first step this trigger runs. */
  starts_at: idSchema("step"),
});

export const automationStepSchema = z.object({
  id: idSchema("step"),
  name: nameText,
  type: z.enum(AUTOMATION_STEP_TYPES),
  app: z.string().max(KIND_LIMITS.maxNameLength).default(""),
  operation: z.string().max(120).default(""),
  description: bodyText.default(""),
  inputs: z.array(keyValueSchema).max(KIND_LIMITS.maxKeyValuePairs).default([]),
  /** Default next step. Empty means the flow ends here. */
  next: optionalRef,
  /** Extra paths: condition outcomes, or the body of a loop. */
  branches: z
    .array(z.object({ label: nameText, condition: bodyText.default(""), goto: idSchema("step") }))
    .max(AUTOMATION_LIMITS.maxBranches)
    .default([]),
});

export const automationIntegrationSchema = z.object({
  id: idSchema("int"),
  app: nameText,
  purpose: bodyText.default(""),
  auth: z.enum(["oauth", "api_key", "basic", "webhook_secret", "none"]).default("api_key"),
});

export const automationErrorPolicySchema = z.object({
  id: idSchema("err"),
  /** A step id, or "all". */
  applies_to: z.string().min(1).max(KIND_LIMITS.maxIdLength),
  strategy: z.enum(["retry", "skip", "stop", "notify", "fallback"]),
  max_retries: z.number().int().min(0).max(10).default(0),
  notify: z.string().max(KIND_LIMITS.maxNameLength).default(""),
  fallback_step: optionalRef,
});

export const automationVariableSchema = z.object({
  id: idSchema("var"),
  name: nameText,
  kind: z.enum(["config", "secret"]),
  description: bodyText.default(""),
});

const briefSchema = z.object({
  goal: bodyText.default(""),
  expected_volume: bodyText.default(""),
});

const automationObject = z.object({
  ...blueprintBaseShape,
  kind: z.literal("automation"),
  brief: briefSchema.default({ goal: "", expected_volume: "" }),
  triggers: z.array(automationTriggerSchema).max(AUTOMATION_LIMITS.maxTriggers).default([]),
  steps: z.array(automationStepSchema).max(AUTOMATION_LIMITS.maxSteps).default([]),
  integrations: z.array(automationIntegrationSchema).max(AUTOMATION_LIMITS.maxIntegrations).default([]),
  error_policies: z.array(automationErrorPolicySchema).max(AUTOMATION_LIMITS.maxErrorPolicies).default([]),
  variables: z.array(automationVariableSchema).max(AUTOMATION_LIMITS.maxVariables).default([]),
});

type AutomationDoc = z.infer<typeof automationObject>;

export function automationIntegrityIssues(doc: AutomationDoc): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  const stepIds = idSet(doc.steps);

  for (const collection of AUTOMATION_COLLECTIONS) {
    issues.push(...duplicateIdIssues(collection, doc[collection]));
  }

  doc.triggers.forEach((trigger, index) => {
    issues.push(...unknownRefIssues(["triggers", index, "starts_at"], trigger.starts_at, stepIds, "step"));
  });

  doc.steps.forEach((step, index) => {
    issues.push(...unknownRefIssues(["steps", index, "next"], step.next, stepIds, "step"));
    step.branches.forEach((branch, branchIndex) => {
      issues.push(...unknownRefIssues(["steps", index, "branches", branchIndex, "goto"], branch.goto, stepIds, "step"));
    });
    const needed = step.type === "condition" ? 2 : step.type === "loop" ? 1 : 0;
    if (needed > 0 && step.branches.length < needed) {
      issues.push({ path: ["steps", index, "branches"], message: `${step.type} steps need at least ${needed} branch(es)` });
    }
    if (needed === 0 && step.branches.length > 0) {
      issues.push({ path: ["steps", index, "branches"], message: `${step.type} steps cannot have branches` });
    }
  });

  doc.error_policies.forEach((policy, index) => {
    if (policy.applies_to !== "all") {
      issues.push(...unknownRefIssues(["error_policies", index, "applies_to"], policy.applies_to, stepIds, "step"));
    }
    if (policy.strategy === "fallback") {
      if (policy.fallback_step === "") {
        issues.push({ path: ["error_policies", index, "fallback_step"], message: "fallback needs a fallback_step" });
      }
      issues.push(...unknownRefIssues(["error_policies", index, "fallback_step"], policy.fallback_step, stepIds, "step"));
    }
  });

  return issues;
}

/**
 * Steps nothing can reach from a trigger or an error fallback. Not part of the schema, because a
 * half-built flow is a normal state while editing. Use it as a warning in the UI and the chat.
 */
export function findUnreachableSteps(doc: AutomationDoc): string[] {
  const byId = new Map(doc.steps.map((step) => [step.id, step]));
  const seen = new Set<string>();
  const queue: string[] = [
    ...doc.triggers.map((trigger) => trigger.starts_at),
    ...doc.error_policies.map((policy) => policy.fallback_step).filter((id) => id !== ""),
  ];

  while (queue.length > 0) {
    const id = queue.pop() as string;
    const step = byId.get(id);
    if (step === undefined || seen.has(id)) {
      continue;
    }
    seen.add(id);
    if (step.next !== "") {
      queue.push(step.next);
    }
    for (const branch of step.branches) {
      queue.push(branch.goto);
    }
  }

  return doc.steps.filter((step) => !seen.has(step.id)).map((step) => step.id);
}

export const automationBlueprintSchema = automationObject.superRefine((doc, ctx) => {
  addIntegrityIssues(ctx, automationIntegrityIssues(doc));
});

export type AutomationBlueprint = z.infer<typeof automationBlueprintSchema>;
