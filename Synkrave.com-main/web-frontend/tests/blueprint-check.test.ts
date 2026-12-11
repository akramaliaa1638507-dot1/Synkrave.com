import { describe, expect, it } from "vitest";
import { checkBlueprint } from "../lib/blueprint-check";

function messages(blueprint: unknown, kind: string | null): string[] {
  return checkBlueprint(blueprint, kind).map((issue) => `${issue.level}: ${issue.message}`);
}

describe("checkBlueprint: general", () => {
  it("reports an error when the blueprint is not an object", () => {
    expect(messages("nope", "website")).toEqual(["error: The blueprint could not be read."]);
    expect(messages(null, null)).toEqual(["error: The blueprint could not be read."]);
  });

  it("says nothing about a kind it does not know", () => {
    expect(messages({}, "hologram")).toEqual([]);
  });

  it("never returns more than 30 issues", () => {
    const entities = Array.from({ length: 40 }, (_, index) => ({ name: `E${index}` }));
    expect(checkBlueprint({ entities, apis: [] }, null)).toHaveLength(30);
  });
});

describe("checkBlueprint: website", () => {
  it("reports an error when there are no pages", () => {
    expect(messages({}, "website")).toEqual(["error: No pages were generated."]);
  });

  it("accepts a complete small site", () => {
    const site = {
      pages: [{ id: "page_home", name: "Home", path: "/", meta_description: "Welcome", in_nav: true }],
      sections: [{ id: "sec_hero", page_id: "page_home", cta_label: "Start", cta_target: "page_home" }],
    };
    expect(messages(site, "website")).toEqual([]);
  });

  it("warns about navigation, meta description and empty pages", () => {
    const site = { pages: [{ id: "page_home", name: "Home", path: "/", in_nav: false }], sections: [] };
    expect(messages(site, "website")).toEqual([
      "warning: No page appears in the navigation.",
      "warning: 1 of 1 pages have no meta description.",
      'warning: No sections on "Home".',
    ]);
  });

  it("warns about a button that has a label but no target", () => {
    const site = {
      pages: [{ id: "page_home", name: "Home", path: "/", meta_description: "x" }],
      sections: [{ id: "sec_hero", page_id: "page_home", cta_label: "Buy", cta_target: "" }],
    };
    expect(messages(site, "website")).toEqual(["warning: 1 button(s) have a label but nowhere to go."]);
  });
});

describe("checkBlueprint: app", () => {
  it("reports an error when there are no screens", () => {
    expect(messages({}, "app")).toEqual(["error: No screens were generated."]);
  });

  it("reports an error when no screen has blocks", () => {
    const app = { screens: [{ id: "scr_home", name: "Home", nav: "tab" }], blocks: [] };
    expect(messages(app, "app")).toEqual(["error: No screen has any blocks, so the app has no content."]);
  });

  it("warns when no screen is in the tab bar", () => {
    const app = {
      screens: [{ id: "scr_home", name: "Home", nav: "stack" }],
      blocks: [{ id: "blk_1", screen_id: "scr_home" }],
    };
    expect(messages(app, "app")).toEqual(["warning: No screen is in the bottom tab bar."]);
  });

  it("warns when there are data models but no endpoints", () => {
    const app = {
      screens: [{ id: "scr_home", name: "Home", nav: "tab" }],
      blocks: [{ id: "blk_1", screen_id: "scr_home", data_model: "model_task" }],
      models: [{ id: "model_task", name: "Task" }],
      endpoints: [],
    };
    expect(messages(app, "app")).toEqual(["warning: There are data models but no API endpoints."]);
  });
});

describe("checkBlueprint: website_app", () => {
  it("runs both the website and the app checks", () => {
    expect(messages({}, "website_app")).toEqual([
      "error: No pages were generated.",
      "error: No screens were generated.",
    ]);
  });
});

describe("checkBlueprint: automation", () => {
  it("reports an error when there is no trigger and no step", () => {
    expect(messages({}, "automation")).toEqual([
      "error: No trigger was generated, so nothing would start this automation.",
      "error: No steps were generated.",
    ]);
  });

  it("warns about a step that no trigger can reach", () => {
    const flow = {
      triggers: [{ id: "trg_1", starts_at: "step_1" }],
      steps: [{ id: "step_1", next: "step_2" }, { id: "step_2" }, { id: "step_3", name: "Orphan" }],
      error_policies: [{ id: "err_1" }],
    };
    expect(messages(flow, "automation")).toEqual(["warning: 1 step(s) can't be reached from a trigger: \"Orphan\"."]);
  });

  it("follows condition branches when it looks for unreachable steps", () => {
    const flow = {
      triggers: [{ id: "trg_1", starts_at: "step_1" }],
      steps: [{ id: "step_1", branches: [{ goto: "step_3" }] }, { id: "step_3" }],
      error_policies: [{ id: "err_1" }],
    };
    expect(messages(flow, "automation")).toEqual([]);
  });

  it("warns when no error handling is defined", () => {
    const flow = { triggers: [{ id: "trg_1", starts_at: "step_1" }], steps: [{ id: "step_1" }], error_policies: [] };
    expect(messages(flow, "automation")).toEqual([
      "warning: No error handling is defined. A failed step would stop the run with no alert.",
    ]);
  });

  it("warns about an app used in a step but not listed as an integration", () => {
    const flow = {
      triggers: [{ id: "trg_1", starts_at: "step_1" }],
      steps: [{ id: "step_1", next: "step_2", app: "Slack" }, { id: "step_2", app: "Gmail" }],
      error_policies: [{ id: "err_1" }],
      integrations: [],
    };
    expect(messages(flow, "automation")).toEqual([
      'warning: "Slack", "Gmail" are used in steps but not listed as an integration.',
    ]);
  });
});

describe("checkBlueprint: agent", () => {
  it("reports what an empty agent is missing", () => {
    expect(messages({}, "agent")).toEqual([
      "error: The agent has no role.",
      "error: No guardrails were generated.",
      "warning: There is no system prompt outline.",
      "warning: No handoff is defined for when the agent can't help.",
      "warning: No test scenarios were generated.",
    ]);
  });

  const base = {
    profile: { role: "Support agent", system_prompt: "Be helpful." },
    handoffs: [{ id: "ho_1" }],
    eval_cases: [{ id: "eval_1" }],
  };

  it("warns about a tool that writes data with no approval and no guardrail", () => {
    const agent = {
      ...base,
      tools: [{ id: "tool_mail", name: "Send email", side_effect: "writes" }],
      guardrails: [{ id: "rule_1", tool_ids: [] }],
    };
    expect(messages(agent, "agent")).toEqual(['warning: "Send email" can change data with no approval step or guardrail.']);
  });

  it("accepts a writing tool that needs approval", () => {
    const agent = {
      ...base,
      tools: [{ id: "tool_mail", name: "Send email", side_effect: "writes", needs_approval: true }],
      guardrails: [{ id: "rule_1", tool_ids: [] }],
    };
    expect(messages(agent, "agent")).toEqual([]);
  });

  it("accepts a writing tool that a guardrail covers", () => {
    const agent = {
      ...base,
      tools: [{ id: "tool_mail", name: "Send email", side_effect: "writes" }],
      guardrails: [{ id: "rule_1", tool_ids: ["tool_mail"] }],
    };
    expect(messages(agent, "agent")).toEqual([]);
  });
});

describe("checkBlueprint: legacy (no kind)", () => {
  it("reports an error and a warning for an empty blueprint", () => {
    expect(messages({}, null)).toEqual([
      "error: No entities were generated.",
      "warning: No API endpoints were generated.",
    ]);
  });

  it("warns when a table has no id field", () => {
    const doc = { entities: [{ name: "User", fields: ["email", "name"] }], apis: [{ method: "GET", route: "/users" }] };
    expect(messages(doc, null)).toEqual(['warning: "User" has no id field. Most tables need a primary key.']);
  });

  it("accepts id, uuid and <entity>_id as the primary key", () => {
    const doc = {
      entities: [
        { name: "User", fields: ["id", "email"] },
        { name: "Task", fields: ["uuid"] },
        { name: "Order", fields: ["order_id"] },
      ],
      apis: [{ method: "GET", route: "/users" }],
    };
    expect(messages(doc, null)).toEqual([]);
  });

  it("warns about a repeated entity", () => {
    const doc = {
      entities: [{ name: "User", fields: ["id"] }, { name: "User", fields: ["id"] }],
      apis: [{ method: "GET", route: "/users" }],
    };
    expect(messages(doc, null)).toEqual(['warning: "User" appears more than once.']);
  });

  it("warns about a repeated endpoint, ignoring case", () => {
    const doc = {
      entities: [{ name: "User", fields: ["id"] }],
      apis: [{ method: "get", route: "/a" }, { method: "GET", route: "/A" }],
    };
    expect(messages(doc, null)).toEqual(["warning: GET /A appears more than once."]);
  });
});

describe("checkBlueprint: web_platform", () => {
  const good = {
    pages: [{ id: "page_home", name: "Home", path: "/" }],
    sections: [{ id: "sec_hero", page_id: "page_home", type: "hero", heading: "Hello", body: "Welcome" }],
    models: [{ id: "model_booking", name: "Booking" }],
    endpoints: [{ id: "api_list", method: "GET", path: "/api/bookings", model_id: "model_booking", auth: "user" }],
    stack: { login: "email" },
  };

  it("has no screen complaints and no error for a good platform", () => {
    const found = messages(good, "web_platform");
    expect(found.some((line) => line.startsWith("error:"))).toBe(false);
    expect(found.some((line) => line.includes("screens"))).toBe(false);
  });

  it("reports an error when there are no data models", () => {
    expect(messages({ ...good, models: [], endpoints: [] }, "web_platform")).toContain("error: No data models were generated.");
  });

  it("warns about a model no endpoint uses", () => {
    const extra = { ...good, models: [...good.models, { id: "model_member", name: "Member" }] };
    expect(messages(extra, "web_platform")).toContain(`warning: Not used by any endpoint: "Member".`);
  });

  it("warns when sign-in is off but endpoints need a signed-in person", () => {
    expect(messages({ ...good, stack: { login: "none" } }, "web_platform")).toContain(
      "warning: Sign-in is off, but 1 endpoint needs a signed-in person.",
    );
  });
});
