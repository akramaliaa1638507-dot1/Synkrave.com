import { describe, expect, it } from "vitest";
import { decideMode } from "../../src/codegen/mode-routing";
import {
  BLUEPRINT_KINDS,
  SPEC_LIMITS,
  buildTargetsForKind,
  validateBuildSpec,
} from "../../src/codegen/spec-schema";
import { assertBuildSpecReady, assertSpecConsistency, getBuildSpecGeneration, idPrefixesIn } from "../../src/codegen/spec-tool";

const view = (n: string) => ({ id: `view_${n}`, title: `View ${n}`, purpose: "Shows something", elements: ["Heading", "Button"] });

function websiteSpec(): Record<string, unknown> {
  return {
    app_name: "Flour and Salt",
    summary: "A small bakery site with a menu and an order enquiry form.",
    views: [view("home"), view("menu"), view("contact")],
    data_types: [
      { id: "data_menu_item", name: "Menu item", fields: [{ name: "name", type: "text" }, { name: "price", type: "number" }], sample_rows: 4 },
    ],
    features: [{ id: "feat_enquiry", title: "Order enquiry", description: "A form to ask for an order.", view_ids: ["view_contact"] }],
    style: { mood: "warm and friendly", primary_color: "#c2410c" },
    accounts: { needs_login: false },
  };
}

function agentSpec(): Record<string, unknown> {
  return {
    ...websiteSpec(),
    views: [],
    features: [{ id: "feat_support", title: "Order support", description: "Answers order questions.", view_ids: [] }],
    agent: {
      role: "Answers order and returns questions for a shoe shop.",
      tools: [{ id: "tool_lookup_order", name: "lookup_order", description: "Finds an order by number.", inputs: ["order_number"] }],
      guardrails: ["Refuse anything unrelated to the shop", "Never reveal another customer's data"],
    },
  };
}

function automationSpec(): Record<string, unknown> {
  return {
    ...websiteSpec(),
    views: [],
    features: [{ id: "feat_lead_flow", title: "Lead flow", description: "Handles new leads.", view_ids: [] }],
    automation: {
      triggers: [
        { id: "trg_new_lead", type: "webhook", description: "A new lead arrives." },
        { id: "trg_digest", type: "schedule", description: "Daily digest.", schedule: "every day at 9 am" },
      ],
      steps: [
        { id: "step_score", title: "Score the lead", action: "Give the lead 0 to 100 points." },
        { id: "step_email", title: "Email the team", action: "Send a summary.", connector: "email" },
      ],
    },
  };
}

describe("validateBuildSpec", () => {
  it("accepts a good website spec and adds the fields only the server may set", () => {
    const result = validateBuildSpec("website", websiteSpec());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.spec.kind).toBe("website");
    expect(result.spec.spec_version).toBe(1);
    expect(result.spec.data_mode).toBe("sample_data");
  });

  it("refuses a model that tries to set kind, version or data mode", () => {
    for (const extra of [{ kind: "agent" }, { spec_version: 9 }, { data_mode: "database" }]) {
      expect(validateBuildSpec("website", { ...websiteSpec(), ...extra }).success).toBe(false);
    }
  });

  it("accepts good agent and automation specs", () => {
    expect(validateBuildSpec("agent", agentSpec()).success).toBe(true);
    expect(validateBuildSpec("automation", automationSpec()).success).toBe(true);
  });

  it("requires the block that belongs to the kind, and refuses it on other kinds", () => {
    expect(validateBuildSpec("agent", websiteSpec()).success).toBe(false);
    expect(validateBuildSpec("automation", websiteSpec()).success).toBe(false);
    expect(validateBuildSpec("website", agentSpec()).success).toBe(false);
  });

  it("needs at least one view for a website or app, but not for an agent", () => {
    expect(validateBuildSpec("app", { ...websiteSpec(), views: [] }).success).toBe(false);
    expect(validateBuildSpec("agent", agentSpec()).success).toBe(true);
  });

  it("refuses a feature that points at a view that does not exist", () => {
    const spec = websiteSpec();
    spec.features = [{ id: "feat_x", title: "X", description: "Y", view_ids: ["view_missing"] }];
    const result = validateBuildSpec("website", spec);
    expect(result.success).toBe(false);
    expect(result.issues.join(" ")).toContain("view_missing");
  });

  it("refuses duplicate ids", () => {
    const spec = websiteSpec();
    spec.views = [view("home"), view("home")];
    expect(validateBuildSpec("website", spec).success).toBe(false);
  });

  it("refuses a schedule trigger that never says when it runs", () => {
    const spec = automationSpec();
    (spec.automation as { triggers: Array<Record<string, unknown>> }).triggers = [
      { id: "trg_digest", type: "schedule", description: "Daily digest." },
    ];
    expect(validateBuildSpec("automation", spec).success).toBe(false);
  });

  it("refuses wrong id prefixes and bad colours", () => {
    const badId = websiteSpec();
    badId.views = [{ ...view("home"), id: "page_home" }];
    expect(validateBuildSpec("website", badId).success).toBe(false);
    const badColour = websiteSpec();
    badColour.style = { mood: "calm", primary_color: "orange" };
    expect(validateBuildSpec("website", badColour).success).toBe(false);
  });

  it("refuses too many views and a spec that is not short", () => {
    const many = websiteSpec();
    many.views = Array.from({ length: SPEC_LIMITS.maxViews + 1 }, (_, i) => view(`v${i}`));
    expect(validateBuildSpec("website", many).success).toBe(false);

    const long = websiteSpec();
    long.features = Array.from({ length: 12 }, (_, i) => ({
      id: `feat_f${i}`,
      title: "Feature",
      description: "d".repeat(200),
      view_ids: ["view_home"],
    }));
    long.views = Array.from({ length: 12 }, (_, i) => ({ ...view(i === 0 ? "home" : `v${i}`), purpose: "p".repeat(200), elements: Array(8).fill("e".repeat(80)) }));
    expect(JSON.stringify(long).length).toBeGreaterThan(SPEC_LIMITS.maxJsonChars);
    expect(validateBuildSpec("website", long).success).toBe(false);
  });

  it("rejects things that are not objects", () => {
    for (const bad of [null, undefined, "spec", 3, []]) {
      expect(validateBuildSpec("website", bad).success).toBe(false);
    }
  });
});

describe("the build spec tool", () => {
  it("builds for every kind, with a fully inlined closed schema", () => {
    assertBuildSpecReady();
    for (const kind of BLUEPRINT_KINDS) {
      const generation = getBuildSpecGeneration(kind);
      expect(generation.toolName).toBe("emit_build_spec");
      const schema = generation.tool.input_schema as { properties: Record<string, unknown>; required: string[]; additionalProperties: boolean };
      expect(schema.additionalProperties).toBe(false);
      expect(JSON.stringify(schema)).not.toContain("$ref");
      expect(schema.required).toContain("app_name");
      expect(schema.required).toContain("features");
      for (const owned of ["kind", "spec_version", "data_mode"]) {
        expect(owned in schema.properties).toBe(false);
      }
    }
  });

  it("gives agents and automations their own block and nobody else", () => {
    const props = (kind: (typeof BLUEPRINT_KINDS)[number]) =>
      Object.keys((getBuildSpecGeneration(kind).tool.input_schema as { properties: Record<string, unknown> }).properties);
    expect(props("agent")).toContain("agent");
    expect(props("automation")).toContain("automation");
    expect(props("website")).not.toContain("agent");
    expect(props("website")).not.toContain("automation");
  });

  it("names every id prefix of the schema in the prompt, and notices when one is missing", () => {
    const schema = getBuildSpecGeneration("automation").tool.input_schema;
    expect(idPrefixesIn(schema)).toEqual(["data", "feat", "step", "trg", "view"]);
    expect(idPrefixesIn(getBuildSpecGeneration("website").tool.input_schema)).toEqual(["data", "feat", "view"]);
    expect(() => assertSpecConsistency("automation", schema, "only view_ and data_ and feat_ here")).toThrow(/step_/);
  });

  it("never talks about a platform in the shared prompt", () => {
    const prompt = getBuildSpecGeneration("website").systemPrompt.toLowerCase();
    for (const word of ["next.js", "react native", "expo", "tailwind"]) {
      expect(prompt).not.toContain(word);
    }
  });
});

describe("targets and mode routing", () => {
  it("maps every kind to what a generator would build", () => {
    expect(buildTargetsForKind("website")).toEqual(["web"]);
    expect(buildTargetsForKind("web_platform")).toEqual(["web"]);
    expect(buildTargetsForKind("app")).toEqual(["expo"]);
    expect(buildTargetsForKind("website_app")).toEqual(["web", "expo"]);
    expect(buildTargetsForKind("agent")).toEqual(["agent"]);
    expect(buildTargetsForKind("automation")).toEqual(["automation"]);
  });

  it("makes Mode A the default", () => {
    expect(decideMode({ requestedMode: undefined, kind: "website" })).toEqual({
      mode: "A",
      reason: "mode_a_default",
      kind: "website",
      targets: ["web"],
    });
    expect(decideMode({ requestedMode: "build", kind: "website_app" }).targets).toEqual(["web", "expo"]);
  });

  it("sends an explicit blueprint request to Mode B, with no targets", () => {
    expect(decideMode({ requestedMode: "blueprint", kind: "agent" })).toEqual({
      mode: "B",
      reason: "blueprint_requested",
      kind: "agent",
      targets: [],
    });
  });

  it("asks the person when the kind is unclear", () => {
    expect(decideMode({ requestedMode: undefined, kind: null })).toEqual({
      mode: "A",
      reason: "kind_unclear",
      kind: null,
      targets: [],
    });
  });
});
