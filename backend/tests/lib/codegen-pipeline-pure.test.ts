import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL_ID } from "../../src/config/models";
import { acceptGroupFiles, checkPlan, clearGenerators, getGenerator, registerGenerator, type CodeGenerator } from "../../src/codegen/generator";
import { buildGroupPrompt, buildRepairPrompt, MAX_CONTEXT_CHARS } from "../../src/codegen/group-prompt";
import { addUsage, costMicroUsd, wouldPassCap, worstCaseCallMicroUsd, ZERO_USAGE } from "../../src/codegen/job-cost";
import {
  DEFAULT_GROUP_MAX_TOKENS,
  DEFAULT_JOB_COST_CAP_USD,
  DEFAULT_MAX_FIX_ATTEMPTS,
  groupMaxTokens,
  jobCostCapMicroUsd,
  MAX_GROUP_TOKENS_CEILING,
  MAX_JOB_COST_CAP_USD,
  maxFixAttempts,
} from "../../src/codegen/limits";
import { resolveBuildModel, resolveSmallEditModel } from "../../src/codegen/models";
import { bracketBalance, describeProblems, errorsOf, isSafePath, validateFileSet } from "../../src/codegen/validate-files";

const RATES = { inputUsdPerMTok: 10, outputUsdPerMTok: 50 };

describe("limits", () => {
  it("has safe defaults", () => {
    expect(jobCostCapMicroUsd({})).toBe(DEFAULT_JOB_COST_CAP_USD * 1_000_000);
    expect(maxFixAttempts({})).toBe(DEFAULT_MAX_FIX_ATTEMPTS);
    expect(groupMaxTokens({})).toBe(DEFAULT_GROUP_MAX_TOKENS);
  });

  it("gives expensive models a higher cap, and the environment value overrides all", () => {
    expect(jobCostCapMicroUsd({}, "claude-sonnet-5.6")).toBe(1_500_000);
    expect(jobCostCapMicroUsd({}, "claude-opus-5.6")).toBe(2_500_000);
    expect(jobCostCapMicroUsd({ MODE_A_JOB_COST_CAP_USD: "1" }, "claude-opus-5.6")).toBe(1_000_000);
  });

  it("takes values from the environment", () => {
    expect(jobCostCapMicroUsd({ MODE_A_JOB_COST_CAP_USD: "0.5" })).toBe(500_000);
    expect(maxFixAttempts({ MODE_A_MAX_FIX_ATTEMPTS: "0" })).toBe(0);
    expect(maxFixAttempts({ MODE_A_MAX_FIX_ATTEMPTS: "3" })).toBe(3);
    expect(groupMaxTokens({ MODE_A_GROUP_MAX_TOKENS: "4000" })).toBe(4000);
  });

  it("ignores nonsense and never goes past the hard ceilings", () => {
    for (const bad of ["", "abc", "-1", "0", "NaN"]) {
      expect(jobCostCapMicroUsd({ MODE_A_JOB_COST_CAP_USD: bad })).toBe(DEFAULT_JOB_COST_CAP_USD * 1_000_000);
      expect(groupMaxTokens({ MODE_A_GROUP_MAX_TOKENS: bad })).toBe(DEFAULT_GROUP_MAX_TOKENS);
    }
    expect(maxFixAttempts({ MODE_A_MAX_FIX_ATTEMPTS: "-2" })).toBe(DEFAULT_MAX_FIX_ATTEMPTS);
    expect(maxFixAttempts({ MODE_A_MAX_FIX_ATTEMPTS: "1.5" })).toBe(DEFAULT_MAX_FIX_ATTEMPTS);
    expect(jobCostCapMicroUsd({ MODE_A_JOB_COST_CAP_USD: "9999" })).toBe(MAX_JOB_COST_CAP_USD * 1_000_000);
    expect(maxFixAttempts({ MODE_A_MAX_FIX_ATTEMPTS: "99" })).toBe(5);
    expect(groupMaxTokens({ MODE_A_GROUP_MAX_TOKENS: "999999" })).toBe(MAX_GROUP_TOKENS_CEILING);
  });
});

describe("job cost", () => {
  it("is micro dollars: tokens times the price per million", () => {
    // 1,000 input at $10 and 2,000 output at $50 per million = $0.01 + $0.10 = $0.11
    expect(costMicroUsd(RATES, { ...ZERO_USAGE, inputTokens: 1000, outputTokens: 2000 })).toBe(110_000);
  });

  it("is an upper bound: cache writes cost 1.25x and cache reads cost the full input price", () => {
    expect(costMicroUsd(RATES, { ...ZERO_USAGE, cacheWriteTokens: 1000 })).toBe(12_500);
    expect(costMicroUsd(RATES, { ...ZERO_USAGE, cacheReadTokens: 1000 })).toBe(10_000);
  });

  it("adds usage", () => {
    const sum = addUsage({ inputTokens: 1, outputTokens: 2, cacheWriteTokens: 3, cacheReadTokens: 4 }, { inputTokens: 10, outputTokens: 20, cacheWriteTokens: 30, cacheReadTokens: 40 });
    expect(sum).toEqual({ inputTokens: 11, outputTokens: 22, cacheWriteTokens: 33, cacheReadTokens: 44 });
  });

  it("refuses a call whose worst case could pass the cap", () => {
    const worst = worstCaseCallMicroUsd(RATES, 3000, 8000); // about 1,000 input + 8,000 output tokens
    expect(worst).toBe(1000 * 10 + 8000 * 50);
    expect(wouldPassCap(0, worst, 500_000)).toBe(false);
    expect(wouldPassCap(100_000, worst, 500_000)).toBe(true);
    expect(wouldPassCap(0, worst, worst)).toBe(false);
    expect(wouldPassCap(1, worst, worst)).toBe(true);
  });
});

describe("file paths", () => {
  it("accepts normal project paths, including Next and Expo folder names", () => {
    for (const ok of ["package.json", "app/page.tsx", "app/(shop)/menu/[slug]/page.tsx", "src/components/Hero.tsx", ".env.example", ".gitignore", "app/@modal/default.tsx"]) {
      expect(isSafePath(ok)).toBe(true);
    }
  });

  it("refuses unsafe ones", () => {
    for (const bad of ["", "/etc/passwd", "../x.ts", "a/../b.ts", "a//b.ts", "a\\b.ts", "node_modules/x/index.js", ".git/config", ".env", ".env.local", "app/.next/x.js", "a b.ts", "x".repeat(201)]) {
      expect(isSafePath(bad)).toBe(false);
    }
  });
});

describe("validateFileSet", () => {
  const good = [
    { path: "package.json", content: '{ "name": "x" }' },
    { path: "app/page.tsx", content: "export default function Page() {\n  return <main>Hello, it's open</main>;\n}\n" },
  ];

  it("passes a clean set", () => {
    expect(validateFileSet(good)).toEqual([]);
  });

  it("flags secrets, placeholders, empty files, unsafe and duplicate paths as errors", () => {
    const problems = validateFileSet([
      { path: "a.ts", content: "const k = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz';" },
      { path: "b.ts", content: "// ... rest of the code\nexport {}" },
      { path: "c.ts", content: "   " },
      { path: "../d.ts", content: "x" },
      { path: "e.ts", content: "x" },
      { path: "E.ts", content: "y" },
    ]);
    const codes = errorsOf(problems).map((p) => `${p.path}:${p.code}`);
    expect(codes).toContain("a.ts:secret_in_code");
    expect(codes).toContain("b.ts:placeholder_code");
    expect(codes).toContain("c.ts:empty_file");
    expect(codes).toContain("../d.ts:unsafe_path");
    expect(codes).toContain("E.ts:duplicate_path");
  });

  it("treats a broken package.json as an error but another broken json file as a warning", () => {
    const problems = validateFileSet([
      { path: "package.json", content: "{ nope" },
      { path: "tsconfig.json", content: '{ // comment\n "a": 1 }' },
    ]);
    expect(problems.find((p) => p.path === "package.json")?.severity).toBe("error");
    expect(problems.find((p) => p.path === "tsconfig.json")?.severity).toBe("warning");
  });

  it("only warns about unbalanced brackets, so it never causes a paid repair", () => {
    const problems = validateFileSet([{ path: "app/page.tsx", content: "export default function Page() {\n  return (" }]);
    expect(problems.map((p) => p.code)).toEqual(["unbalanced_brackets"]);
    expect(errorsOf(problems)).toEqual([]);
  });

  it("limits the number and the total size of files", () => {
    const many = Array.from({ length: 61 }, (_, i) => ({ path: `f${i}.md`, content: "x" }));
    expect(errorsOf(validateFileSet(many)).map((p) => p.code)).toContain("too_many_files");
    const big = Array.from({ length: 7 }, (_, i) => ({ path: `big${i}.md`, content: "x".repeat(99_000) }));
    expect(errorsOf(validateFileSet(big)).map((p) => p.code)).toContain("total_too_large");
  });

  it("describes problems for the model", () => {
    const text = describeProblems([{ path: "a.ts", code: "x", message: "Broken.", severity: "error" }, { path: "", code: "y", message: "Too big.", severity: "error" }]);
    expect(text).toBe("- a.ts: Broken.\n- (project): Too big.");
  });
});

describe("bracketBalance", () => {
  it("counts only real brackets, not strings or comments", () => {
    expect(bracketBalance("const a = { b: [1, (2)] };")).toBe(0);
    expect(bracketBalance("const s = '{ ( [';")).toBe(0);
    expect(bracketBalance("// { ( [\n/* { */ const x = 1;")).toBe(0);
    expect(bracketBalance("const t = `{ ${a} (`;")).toBe(0);
    expect(bracketBalance("function f() {")).toBe(1);
    expect(bracketBalance("}")).toBe(-1);
  });

  it("does not let an apostrophe in text swallow the rest of the file", () => {
    expect(bracketBalance("const x = <p>Don't</p>;\nconst y = { a: 1 };\n")).toBe(0);
  });
});

describe("plans and generators", () => {
  const group = (key: string, ...paths: string[]) => ({ key, title: key, paths, instructions: "do it" });

  it("accepts a good plan and explains a bad one", () => {
    expect(checkPlan([group("a", "app/page.tsx"), group("b", "app/about/page.tsx")], ["package.json"])).toEqual([]);
    expect(checkPlan([], [])).toContain("the plan has no groups");
    expect(checkPlan([group("a", "x.ts"), group("a", "y.ts")], []).join(" ")).toContain("duplicate group key a");
    expect(checkPlan([group("a", "package.json")], ["package.json"]).join(" ")).toContain("scaffold");
    expect(checkPlan([group("a", "x.ts"), group("b", "X.ts")], []).join(" ")).toContain("planned twice");
    expect(checkPlan([group("a", "../x.ts")], []).join(" ")).toContain("unsafe path");
    expect(checkPlan(Array.from({ length: 13 }, (_, i) => group(`g${i}`, `f${i}.ts`)), []).join(" ")).toContain("more than 12");
  });

  it("keeps only the files a group may write, once each", () => {
    const { accepted, dropped } = acceptGroupFiles({ paths: ["a.ts", "b.ts"] }, [
      { path: "a.ts", content: "1" },
      { path: "evil.ts", content: "2" },
      { path: "a.ts", content: "3" },
    ]);
    expect(accepted).toEqual([{ path: "a.ts", content: "1" }]);
    expect(dropped).toEqual(["evil.ts", "a.ts"]);
  });

  it("registers and clears generators", () => {
    const stub: CodeGenerator = { target: "web", systemPrompt: () => "rules", scaffold: () => ({}), plan: () => [] };
    clearGenerators();
    expect(getGenerator("web")).toBe(undefined);
    registerGenerator(stub);
    expect(getGenerator("web")).toBe(stub);
    expect(getGenerator("expo")).toBe(undefined);
    clearGenerators();
  });
});

describe("prompts", () => {
  it("names the exact files, the existing files and the tool", () => {
    const text = buildGroupPrompt({ key: "k", title: "Pages", paths: ["app/page.tsx"], instructions: "Make a home page." }, ["package.json"], [{ path: "package.json", content: "{}" }]);
    expect(text).toContain("Make a home page.");
    expect(text).toContain("- app/page.tsx");
    expect(text).toContain("- package.json");
    expect(text).toContain("--- package.json ---");
    expect(text).toContain("emit_files");
  });

  it("does not carry more context than the limit", () => {
    const big = { path: "big.ts", content: "x".repeat(MAX_CONTEXT_CHARS + 10) };
    const text = buildGroupPrompt({ key: "k", title: "T", paths: ["a.ts"], instructions: "i" }, ["big.ts"], [big]);
    expect(text).toContain("not shown, too long");
    expect(text.length).toBeLessThan(MAX_CONTEXT_CHARS);
  });

  it("builds a repair prompt for broken and for missing files", () => {
    const problems = [{ path: "a.ts", code: "x", message: "Broken.", severity: "error" as const }];
    const withFiles = buildRepairPrompt(problems, [{ path: "a.ts", content: "bad" }], ["a.ts"]);
    expect(withFiles).toContain("- a.ts: Broken.");
    expect(withFiles).toContain("bad");
    expect(buildRepairPrompt(problems, [], ["a.ts"])).toContain("missing");
  });
});

describe("which model", () => {
  it("uses the default model unless told otherwise", () => {
    expect(resolveBuildModel({})?.id).toBe(DEFAULT_MODEL_ID);
    expect(resolveSmallEditModel({})?.id).toBe(DEFAULT_MODEL_ID);
  });

  it("fails closed for a model that is not a runnable entry of config/models.ts", () => {
    expect(resolveBuildModel({ MODE_A_MODEL_ID: "claude-sonnet-5-5" })).toBe(undefined);
    expect(resolveBuildModel({ MODE_A_MODEL_ID: "gemini-3-5-pro" })).toBe(undefined);
  });

  it("falls back to the main model when the small model is not available", () => {
    expect(resolveSmallEditModel({ MODE_A_SMALL_MODEL_ID: "not-a-model" })?.id).toBe(DEFAULT_MODEL_ID);
  });
});
