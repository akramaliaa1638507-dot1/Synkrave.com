import { describe, expect, it } from "vitest";
import { capabilityReport } from "../../src/codegen/capabilities";
import type { StoredBuildSpec } from "../../src/codegen/spec-schema";

describe("capabilityReport", () => {
  it("marks a service we cannot connect as not supported", () => {
    const spec = {
      automation: {
        triggers: [{ id: "trg_form", type: "webhook", description: "A form is sent" }],
        steps: [
          { id: "step_a", title: "Tell the team", action: "Post a message", connector: "Slack" },
          { id: "step_b", title: "Add to CRM", action: "Add a contact", connector: "Salesforce" },
        ],
      },
    } as unknown as StoredBuildSpec;
    const report = capabilityReport(spec);
    expect(report.works).toContain("Tell the team");
    expect(report.notSupported).toEqual(["Add to CRM: this service cannot be connected yet"]);
  });
});
