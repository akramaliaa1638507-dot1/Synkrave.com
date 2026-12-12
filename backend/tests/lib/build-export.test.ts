import { describe, expect, it } from "vitest";
import { BuildExportError, buildExportOf, cronRunsMoreThanDaily, MARKER_FILE, parseEnvExample, slugOfName } from "../../src/codegen/build-export";
import { agentScaffold } from "../../src/codegen/generators/agent-scaffold";
import { automationScaffold } from "../../src/codegen/generators/automation-scaffold";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";
import { createZip, crc32 } from "../../src/lib/zip-writer";

/**
 * Taking a finished build out of Synkrave (phase 18), the pure part: the file list, the marker, the
 * environment variable list and the cron warning, using the REAL scaffolds of the agent and automation
 * generators. Nothing here calls a network or a database. What these tests cannot show: that GitHub or Vercel
 * accept the result (the routes are in tests/db/build-export-routes.test.ts, not run by the assistant) and that
 * a real Next.js build of these files succeeds.
 */

function agentSpec(): StoredBuildSpec {
  const r = validateBuildSpec("agent", {
    app_name: "Shop Helper", summary: "Answers questions.", views: [], data_types: [],
    features: [{ id: "feat_a", title: "Answer", description: "d", view_ids: [] }], style: { mood: "x" }, accounts: { needs_login: false },
    agent: { role: "Support.", tools: [], guardrails: ["Be nice."] },
  });
  if (!r.success) throw new Error(r.issues.join());
  return r.spec;
}

function automationSpec(schedule: string): StoredBuildSpec {
  const r = validateBuildSpec("automation", {
    app_name: "Order Alerts", summary: "Tells the team.", views: [], data_types: [],
    features: [{ id: "feat_a", title: "Alert", description: "d", view_ids: [] }], style: { mood: "x" }, accounts: { needs_login: false },
    automation: {
      triggers: [{ id: "trg_order", type: "webhook", description: "New order" }, { id: "trg_time", type: "schedule", description: "On a schedule", schedule }],
      steps: [{ id: "step_read", title: "Read", action: "Read." }],
    },
  });
  if (!r.success) throw new Error(r.issues.join());
  return r.spec;
}

describe("names and env file", () => {
  it("makes a safe slug", () => {
    expect(slugOfName("Flour & Salt Bakery!")).toBe("flour-salt-bakery");
    expect(slugOfName("  ")).toBe("synkrave-project");
    expect(slugOfName("Café Zürich")).toBe("cafe-zurich");
    expect(slugOfName("x".repeat(100))).toHaveLength(48);
  });

  it("reads variables and the comment above each", () => {
    const vars = parseEnvExample("# Your key. Never commit it.\nANTHROPIC_API_KEY=\n\n# Optional model.\nAGENT_MODEL=\nPLAIN=1\nlowercase=x\n");
    expect(vars).toEqual([
      { name: "ANTHROPIC_API_KEY", note: "Your key. Never commit it." },
      { name: "AGENT_MODEL", note: "Optional model." },
      { name: "PLAIN", note: "" },
    ]);
    expect(parseEnvExample(undefined)).toEqual([]);
  });
});

describe("cron frequency", () => {
  it("is daily only when minute and hour are single numbers", () => {
    for (const ok of ["0 9 * * *", "30 18 * * 1-5", "0 0 * * 1"]) expect(cronRunsMoreThanDaily(ok)).toBe(false);
    for (const many of ["*/15 * * * *", "0 * * * *", "0 */2 * * *", "0 9,17 * * *", "* * * * *", "0 9 *", ""]) expect(cronRunsMoreThanDaily(many)).toBe(true);
  });
});

describe("buildExportOf", () => {
  it("adds the marker, keeps every file, and is the same every time", () => {
    const files = agentScaffold(agentSpec());
    const a = buildExportOf({ jobId: "j1", target: "agent", appName: "Shop Helper", files });
    const b = buildExportOf({ jobId: "j1", target: "agent", appName: "Shop Helper", files });
    expect(a).toEqual(b);
    expect(a.slug).toBe("shop-helper");
    expect(a.files.map((f) => f.path)).toEqual([...Object.keys(files).sort(), MARKER_FILE]);
    expect(JSON.parse(a.files.at(-1)?.content ?? "{}")).toEqual({ exportedBy: "synkrave", mode: "build", target: "agent", jobId: "j1" });
    expect(a.warnings).toEqual([]);
  });

  it("does not add a second marker when the project already has one", () => {
    const out = buildExportOf({ jobId: "j", target: "web", appName: "A", files: { "synkrave.json": "{}", "app/page.tsx": "x" } });
    expect(out.files.filter((f) => f.path === MARKER_FILE)).toHaveLength(1);
  });

  it("lists the variables an agent needs and marks the key as required", () => {
    const out = buildExportOf({ jobId: "j", target: "agent", appName: "A", files: agentScaffold(agentSpec()) });
    expect(out.envVars.map((v) => [v.name, v.required])).toEqual([["ANTHROPIC_API_KEY", true], ["AGENT_MODEL", false]]);
    expect(out.envVars[0]?.note).toContain("Anthropic API key");
  });

  it("marks only the secrets of the routes an automation really has", () => {
    const withBoth = buildExportOf({ jobId: "j", target: "automation", appName: "A", files: automationScaffold(automationSpec("every weekday at 9am")) });
    const required = withBoth.envVars.filter((v) => v.required).map((v) => v.name);
    expect(required).toEqual(["WEBHOOK_SECRET", "CRON_SECRET"]);
    const noCron = automationScaffold(validateOnlyWebhook());
    const out = buildExportOf({ jobId: "j", target: "automation", appName: "A", files: noCron });
    expect(out.envVars.filter((v) => v.required).map((v) => v.name)).toEqual(["WEBHOOK_SECRET"]);
  });

  it("warns about a schedule that Vercel's free plan refuses, and about nothing else", () => {
    const frequent = buildExportOf({ jobId: "j", target: "automation", appName: "A", files: automationScaffold(automationSpec("every 15 minutes")) });
    expect(frequent.warnings).toHaveLength(1);
    expect(frequent.warnings[0]).toContain("*/15 * * * *");
    expect(frequent.warnings[0]).toContain("Hobby");
    const daily = buildExportOf({ jobId: "j", target: "automation", appName: "A", files: automationScaffold(automationSpec("every weekday at 9am")) });
    expect(daily.warnings).toEqual([]);
  });

  it("refuses an empty build, an unsafe path and a build that is too large", () => {
    expect(() => buildExportOf({ jobId: "j", target: "web", appName: "A", files: {} })).toThrow();
    for (const path of ["../x.ts", "/etc/passwd", "a//b.ts"]) {
      let error: unknown;
      try {
        buildExportOf({ jobId: "j", target: "web", appName: "A", files: { [path]: "x" } });
      } catch (e) {
        error = e;
      }
      expect(error instanceof BuildExportError).toBe(true);
    }
    const many = Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`f${i}.ts`, "x"]));
    expect(() => buildExportOf({ jobId: "j", target: "web", appName: "A", files: many })).toThrow();
  });

  it("makes a real ZIP of the bundle inside one folder", () => {
    const out = buildExportOf({ jobId: "j", target: "agent", appName: "Shop Helper", files: agentScaffold(agentSpec()) });
    const zip = createZip(out.files, out.slug);
    expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
    const text = zip.toString("latin1");
    expect(text).toContain("shop-helper/package.json");
    expect(text).toContain("shop-helper/synkrave.json");
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

function validateOnlyWebhook(): StoredBuildSpec {
  const r = validateBuildSpec("automation", {
    app_name: "Order Alerts", summary: "Tells the team.", views: [], data_types: [],
    features: [{ id: "feat_a", title: "Alert", description: "d", view_ids: [] }], style: { mood: "x" }, accounts: { needs_login: false },
    automation: { triggers: [{ id: "trg_order", type: "webhook", description: "New order" }], steps: [{ id: "step_read", title: "Read", action: "Read." }] },
  });
  if (!r.success) throw new Error(r.issues.join());
  return r.spec;
}
