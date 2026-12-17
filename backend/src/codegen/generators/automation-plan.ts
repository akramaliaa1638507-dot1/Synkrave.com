import type { FilePlanGroup } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { CONNECTOR_LABEL, stepsOf, triggerRoutesOf } from "./automation-names";

/**
 * The one group of files the model writes for an automation project (phase 16): lib/steps.ts, one model
 * call. The ids, titles and connectors of the steps are decided in code and written into the instructions,
 * so the checks can hold the model to them. A spec always has at least one step, so the plan is never empty.
 */

export function automationPlan(spec: StoredBuildSpec): FilePlanGroup[] {
  const triggers = triggerRoutesOf(spec);
  const blocks = stepsOf(spec).map((step, index) =>
    [
      `${index + 1}. id "${step.id}", title ${JSON.stringify(step.title)}`,
      `   What it does: ${step.action}`,
      step.connectorHint === undefined ? "" : `   The spec names this service: ${step.connectorHint}`,
      `   Connector: ${CONNECTOR_LABEL[step.kind]}`,
      step.kind === "unsupported"
        ? "   This step must be skipped: return status skipped and say the service is not supported in this version."
        : "",
    ]
      .filter((l) => l !== "")
      .join("\n"),
  );
  const instructions = [
    "Write lib/steps.ts: export const steps: AutomationStep[] with exactly these steps, in this order, each with exactly this id and title.",
    `The automation starts from: ${triggers.map((t) => `${t.description} (${t.type})`).join("; ")}. The trigger payload (ctx.trigger.payload) is whatever the caller sent. For a schedule it is null.`,
    "",
    ...blocks,
  ].join("\n");
  return [{ key: "steps", title: "Steps", paths: ["lib/steps.ts"], contextPaths: ["lib/automation-types.ts"], instructions }];
}
