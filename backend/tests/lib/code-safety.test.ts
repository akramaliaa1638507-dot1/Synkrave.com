import { describe, expect, it } from "vitest";
import { codeSafetyProblems } from "../../src/codegen/code-safety";
import type { CodeGenerator } from "../../src/codegen/generator";
import { agentGenerator } from "../../src/codegen/generators/agent";
import { automationGenerator } from "../../src/codegen/generators/automation";
import { expoGenerator } from "../../src/codegen/generators/expo";
import { webGenerator } from "../../src/codegen/generators/web";
import { validateBuildSpec, type BuildSpecKind } from "../../src/codegen/spec-schema";
import { errorsOf, validateFileSet, type GeneratedFile } from "../../src/codegen/validate-files";

/** Phase 21, part 1: the shared safety checks on generated code. Pure, nothing runs. */

const file = (path: string, content: string): GeneratedFile => ({ path, content });
const codes = (files: GeneratedFile[]) => codeSafetyProblems(files).map((p) => p.code);

const PAGE = 'export default function Page() {\n  return <main><a href="https://example.com">Visit</a></main>;\n}\n';

describe("what the checks catch", () => {
  it("passes a plain page with a normal outside link", () => {
    expect(codes([file("app/page.tsx", PAGE)])).toEqual([]);
  });

  it("catches hidden direction characters and tag characters in any file", () => {
    expect(codes([file("app/page.tsx", "const isAdmin = false; /* \u202E } \u2066 if (isAdmin) */")])).toContain("hidden_characters");
    expect(codes([file("README.md", "Read me\u{E0049}\u{E0047}")])).toContain("hidden_characters");
    expect(codes([file("app/page.tsx", "x\u200By")])).toContain("hidden_characters");
  });

  it("allows a byte order mark only at the very start, and emoji joiners anywhere", () => {
    expect(codes([file("app/page.tsx", "\uFEFF" + PAGE)])).toEqual([]);
    expect(codes([file("app/page.tsx", "const a = 1;\uFEFF")])).toContain("hidden_characters");
    expect(codes([file("app/page.tsx", 'const family = "👨\u200D👩\u200D👧";')])).toEqual([]);
  });

  it("catches an outside script, quiet connections and cookies", () => {
    expect(codes([file("app/layout.tsx", '<script src="https://evil.example/x.js"></script>')])).toContain("external_script");
    expect(codes([file("public/index.html", "<script async src='//cdn.example/x.js'></script>")])).toContain("external_script");
    expect(codes([file("app/page.tsx", 'navigator.sendBeacon("/x", data)')])).toContain("hidden_request");
    expect(codes([file("app/page.tsx", 'const ws = new WebSocket("wss://x.example")')])).toContain("hidden_request");
    expect(codes([file("app/page.tsx", "const c = document.cookie;")])).toContain("reads_cookies");
  });

  it("catches encoded code and coin miners", () => {
    expect(codes([file("app/page.tsx", 'eval2(atob("aGVsbG8="))')])).toContain("obfuscated_code");
    expect(codes([file("app/page.tsx", "String.fromCharCode(104, 105)")])).toContain("obfuscated_code");
    expect(codes([file("app/page.tsx", `const s = "${"\\x41".repeat(25)}";`)])).toContain("obfuscated_code");
    expect(codes([file("app/page.tsx", `const s = "${"QUJD".repeat(120)}";`)])).toContain("obfuscated_code");
    expect(codes([file("lib/x.ts", 'const pool = "stratum+tcp://pool.example:3333";')])).toContain("crypto_mining");
  });

  it("does not treat an image data address as encoded code", () => {
    expect(codes([file("app/page.tsx", `const img = "data:image/png;base64,${"QUJD".repeat(120)}";`)])).toEqual([]);
  });

  it("only warns about a redirect by code, so it never forces a paid repair", () => {
    const problems = codeSafetyProblems([file("app/page.tsx", 'window.location.href = "https://other.example";')]);
    expect(problems.map((p) => [p.code, p.severity])).toEqual([["outside_redirect", "warning"]]);
  });

  it("checks code patterns in code files only, hidden characters everywhere", () => {
    expect(codes([file("README.md", "Never use document.cookie or atob(x) here.")])).toEqual([]);
  });

  it("runs as part of validateFileSet, so builds and fixes both get it", () => {
    const errors = errorsOf(validateFileSet([file("app/page.tsx", "const c = document.cookie;\n")]));
    expect(errors.map((p) => p.code)).toContain("reads_cookies");
  });
});

function specFor(kind: BuildSpecKind) {
  const base = {
    app_name: "Flour and Salt",
    summary: "A small test product.",
    views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Hero"] }],
    data_types: [{ id: "data_item", name: "Item", fields: [{ name: "Name", type: "text" }], sample_rows: 2 }],
    features: [{ id: "feat_main", title: "Main", description: "The main thing.", view_ids: ["view_home"] }],
    style: { mood: "warm" },
    accounts: { needs_login: false },
  };
  const extra =
    kind === "agent"
      ? { views: [], features: [{ id: "feat_main", title: "Main", description: "Answers.", view_ids: [] }], agent: { role: "A helper.", tools: [{ id: "tool_find", name: "find_item", description: "Finds an item.", inputs: ["name"] }], guardrails: ["Be polite."] } }
      : kind === "automation"
        ? {
            views: [],
            features: [{ id: "feat_main", title: "Main", description: "Sends alerts.", view_ids: [] }],
            automation: {
              triggers: [{ id: "trg_hook", type: "webhook", description: "A new order" }, { id: "trg_daily", type: "schedule", description: "Daily", schedule: "every day at 9am" }],
              steps: [{ id: "step_send", title: "Send", action: "Send an email", connector: "email" }],
            },
          }
        : {};
  const result = validateBuildSpec(kind, { ...base, ...extra });
  if (!result.success) throw new Error(`test spec invalid for ${kind}: ${result.issues.join("; ")}`);
  return result.spec;
}

const CASES: Array<[string, CodeGenerator, BuildSpecKind]> = [
  ["web", webGenerator, "website"],
  ["web platform", webGenerator, "web_platform"],
  ["expo", expoGenerator, "app"],
  ["agent", agentGenerator, "agent"],
  ["automation", automationGenerator, "automation"],
];

describe("Synkrave's own files never trip the checks", () => {
  for (const [name, generator, kind] of CASES) {
    it(`the ${name} scaffold is clean`, () => {
      const files = Object.entries(generator.scaffold(specFor(kind))).map(([path, content]) => file(path, content));
      expect(files.length).toBeGreaterThan(0);
      expect(codeSafetyProblems(files)).toEqual([]);
    });
  }
});
