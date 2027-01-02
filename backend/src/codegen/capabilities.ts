import { actionKindOf } from "./generators/agent-actions";
import { agentToolsOf, agentWorkersOf, toolHasOutsideEffect } from "./generators/agent-names";
import { stepsOf, triggerRoutesOf } from "./generators/automation-names";
import type { StoredBuildSpec } from "./spec-schema";

/**
 * Phase 48: what a build will and will not do, said BEFORE any credits are reserved. Worked out in code from
 * the spec with the same rules the generators use, so it cannot promise more than they make.
 */
export interface CapabilityReport {
  works: string[];
  demoOnly: string[];
  notSupported: string[];
}

export function capabilityReport(spec: StoredBuildSpec): CapabilityReport {
  const report: CapabilityReport = { works: [], demoOnly: [], notSupported: [] };

  if ("agent" in spec && spec.agent !== undefined) {
    report.works.push("One chat agent that you run with your own AI key.");
    for (const tool of agentToolsOf(spec)) {
      const action = actionKindOf(tool);
      if (action !== undefined)
        report.works.push(`${tool.name}: sends a message to your ${action} once you add your keys and switch it on`);
      else if (toolHasOutsideEffect(tool))
        report.demoOnly.push(`${tool.name}: ${tool.description} (nothing is really sent, booked or saved)`);
      else report.works.push(`${tool.name}: ${tool.description} (on sample data)`);
    }
    const workers = agentWorkersOf(spec);
    if (workers.length > 0) {
      report.works.push(
        `A team: ${workers.map((w) => w.name).join(", ")}. Each ask costs an extra AI call on your key (up to 3 per message).`,
      );
    }
    const canRunDaily = agentToolsOf(spec).some((tool) => actionKindOf(tool) !== undefined);
    if (canRunDaily) report.works.push("Can run one task you set, once a day, and send you the result.");
    report.notSupported.push(
      canRunDaily ? "Your real data, asking your approval before sending, and run history." : "Your real data and running on a schedule.",
    );
    return report;
  }

  if ("automation" in spec && spec.automation !== undefined) {
    for (const trigger of triggerRoutesOf(spec)) report.works.push(`Starts on: ${trigger.description}`);
    for (const step of stepsOf(spec)) {
      (step.kind === "unsupported" ? report.notSupported : report.works).push(
        step.kind === "unsupported" ? `${step.title}: this service cannot be connected yet` : step.title,
      );
    }
    report.demoOnly.push("Nothing goes out until you add your own keys and set AUTOMATION_LIVE=1.");
    return report;
  }

  report.works.push("Starter code for the screens in your description.");
  report.demoOnly.push("It shows sample data, not a real database.");
  return report;
}
