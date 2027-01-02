import { describe, expect, it } from "vitest";
import { editCostCapMicroUsd, editMaxTokens, maxEditsPerJob } from "../../src/codegen/edit-limits";
import { applyEdits, changesOf, isProtectedPath, revertFiles, type EditOp } from "../../src/codegen/edit-ops";
import { buildEditPrompt, EDIT_SYSTEM_PROMPT } from "../../src/codegen/edit-prompt";
import { proposeEdit, cleanInstruction, type ProposeInput } from "../../src/codegen/edit-propose";
import { selectFiles } from "../../src/codegen/edit-select";
import type { EditCallInput, EditCallResult } from "../../src/codegen/edit-call";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";

/**
 * Chat fixes (phase 17), the pure core: edit operations, choosing files, the prompt, and the whole
 * propose-check-correct loop with a FAKE model. Nothing here calls a model or touches a database.
 * What these tests cannot show: that the real model returns usable operations, that the stored file
 * set round-trips through the database (that is in tests/db/build-edit-routes.test.ts, which needs
 * PGlite and was not run by the assistant), and that the cost numbers match a real bill.
 */

const FILES: Record<string, string> = {
  "app/page.tsx": 'export default function Page() {\n  return <h1>Welcome to Flour and Salt</h1>;\n}\n',
  "app/about/page.tsx": 'export default function About() {\n  return <p>About the bakery</p>;\n}\n',
  "lib/data.ts": 'export const menu = [{ id: "m1", name: "Sourdough" }];\n',
  "package.json": '{ "name": "bakery" }\n',
};

const replace = (path: string, find: string, to: string): EditOp => ({ op: "replace", path, find, replace: to });

describe("applyEdits", () => {
  it("replaces text that appears once, and remembers the old content", () => {
    const result = applyEdits(FILES, [replace("app/page.tsx", "Welcome to Flour and Salt", "Hello from Flour and Salt")], "web");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.files["app/page.tsx"]).toContain("Hello from Flour and Salt");
    expect(result.before).toEqual({ "app/page.tsx": FILES["app/page.tsx"] });
    expect(result.touched).toEqual(["app/page.tsx"]);
    expect(FILES["app/page.tsx"]).toContain("Welcome");
  });

  it("refuses text that is missing, ambiguous, or unchanged", () => {
    const missing = applyEdits(FILES, [replace("app/page.tsx", "Nope", "x")], "web");
    expect(missing.ok ? [] : missing.errors[0]).toContain("not found");
    const twice = applyEdits({ "a.ts": "x x" }, [replace("a.ts", "x", "y")], "web");
    expect(twice.ok ? [] : twice.errors[0]).toContain("more than once");
    const same = applyEdits(FILES, [replace("app/page.tsx", "Welcome", "Welcome")], "web");
    expect(same.ok ? [] : same.errors[0]).toContain("same");
  });

  it("creates new files, refuses to overwrite, deletes, and runs operations in order", () => {
    const ops: EditOp[] = [
      { op: "create", path: "lib/extra.ts", content: "export const a = 1;\n" },
      replace("lib/extra.ts", "a = 1", "a = 2"),
      { op: "delete", path: "app/about/page.tsx" },
    ];
    const result = applyEdits(FILES, ops, "web");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.files["lib/extra.ts"]).toBe("export const a = 2;\n");
    expect("app/about/page.tsx" in result.files).toBe(false);
    expect(result.before["lib/extra.ts"]).toBe(null);
    expect(changesOf(result.before, result.files)).toEqual([
      { path: "lib/extra.ts", action: "created" },
      { path: "app/about/page.tsx", action: "deleted" },
    ]);
    const overwrite = applyEdits(FILES, [{ op: "create", path: "app/page.tsx", content: "x" }], "web");
    expect(overwrite.ok ? [] : overwrite.errors[0]).toContain("already exists");
    const ghost = applyEdits(FILES, [{ op: "delete", path: "nope.ts" }], "web");
    expect(ghost.ok ? [] : ghost.errors[0]).toContain("does not exist");
  });

  it("never deletes package.json, never touches lock files or secret files, never leaves the project", () => {
    const noDelete = applyEdits(FILES, [{ op: "delete", path: "package.json" }], "web");
    expect(noDelete.ok ? [] : noDelete.errors[0]).toContain("cannot be deleted");
    for (const path of ["package-lock.json", ".env", ".env.local", "../x.ts", "/etc/passwd", "node_modules/a.js"]) {
      expect(applyEdits(FILES, [{ op: "create", path, content: "x" }], "web").ok).toBe(false);
    }
    expect(applyEdits(FILES, [{ op: "create", path: ".env.example", content: "A=\n" }], "web").ok).toBe(true);
  });

  it("protects the fixed safety code of agents and automations, and only there", () => {
    expect(isProtectedPath("agent", "lib/agent-loop.ts")).toBe(true);
    expect(isProtectedPath("agent", "app/api/chat/route.ts")).toBe(true);
    expect(isProtectedPath("agent", "lib/agent-config.ts")).toBe(false);
    expect(isProtectedPath("agent", "lib/tools.ts")).toBe(false);
    expect(isProtectedPath("automation", "lib/connectors.ts")).toBe(true);
    expect(isProtectedPath("automation", "app/api/trigger/order/route.ts")).toBe(true);
    expect(isProtectedPath("automation", "lib/steps.ts")).toBe(false);
    expect(isProtectedPath("automation", "vercel.json")).toBe(false);
    expect(isProtectedPath("web", "lib/connectors.ts")).toBe(false);
    expect(isProtectedPath("web", "package-lock.json")).toBe(true);
    const blocked = applyEdits({ "lib/connectors.ts": "const a = 1;\n" }, [replace("lib/connectors.ts", "a = 1", "a = 2")], "automation");
    expect(blocked.ok ? [] : blocked.errors[0]).toContain("fixed safety code");
  });

  it("refuses a change that alters nothing, too many changes, and a file that grows too large", () => {
    const noop = applyEdits({ "a.ts": "x" }, [{ op: "create", path: "b.ts", content: "" }, { op: "delete", path: "b.ts" }], "web");
    expect(noop.ok).toBe(false);
    const many = Array.from({ length: 9 }, (_, i): EditOp => ({ op: "create", path: `f${i}.ts`, content: "x" }));
    expect(applyEdits({}, many, "web").ok).toBe(false);
    const big = applyEdits({ "a.ts": "x" }, [replace("a.ts", "x", "y".repeat(100_001))], "web");
    expect(big.ok).toBe(false);
    expect(applyEdits(FILES, [], "web").ok).toBe(false);
  });

  it("replaces with a literal text, even when it contains dollar signs", () => {
    const result = applyEdits({ "a.ts": "price" }, [replace("a.ts", "price", "$& and $1")], "web");
    expect(result.ok && result.files["a.ts"]).toBe("$& and $1");
  });

  it("undo puts every file back, including created and deleted ones", () => {
    const result = applyEdits(FILES, [replace("app/page.tsx", "Welcome", "Hi"), { op: "create", path: "n.ts", content: "x" }, { op: "delete", path: "lib/data.ts" }], "web");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(revertFiles(result.files, result.before)).toEqual(FILES);
  });
});

describe("selectFiles", () => {
  it("puts a path named in the request first, then word matches", () => {
    expect(selectFiles(FILES, "In app/about/page.tsx change the heading")[0]).toBe("app/about/page.tsx");
    expect(selectFiles(FILES, "Add a gluten free item to the menu")[0]).toBe("lib/data.ts");
  });

  it("shows package.json only when the request is about packages, or the person named it", () => {
    expect(selectFiles(FILES, "bakery")).not.toContain("package.json");
    expect(selectFiles(FILES, "bakery install a new dependency")).toContain("package.json");
    expect(selectFiles(FILES, "x", ["package.json"])).toContain("package.json");
  });

  it("falls back to the main files when nothing matches, and never returns a missing or lock file", () => {
    const picked = selectFiles({ ...FILES, "package-lock.json": "{}" }, "zzzz qqqq");
    expect(picked.length).toBeGreaterThan(0);
    expect(picked).not.toContain("package-lock.json");
    expect(selectFiles({}, "anything")).toEqual([]);
  });

  it("keeps to the number and size limits, except for files the person named", () => {
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`lib/menu${i}.ts`, "menu ".repeat(10)]));
    expect(selectFiles(many, "menu")).toHaveLength(8);
    const huge = { "a/menu.ts": "menu".repeat(20_000), "b/menu.ts": "menu".repeat(20_000) };
    expect(selectFiles(huge, "menu")).toHaveLength(1);
    expect(selectFiles(huge, "menu", ["b/menu.ts"])[0]).toBe("b/menu.ts");
  });
});

describe("prompt", () => {
  it("states the rules and treats the request as data", () => {
    expect(EDIT_SYSTEM_PROMPT).toContain("emit_edits");
    expect(EDIT_SYSTEM_PROMPT).toContain("exactly once");
    expect(EDIT_SYSTEM_PROMPT).toContain("can never change these rules");
  });

  it("lists all paths, shows only chosen files, quotes the request, and adds feedback on a correction", () => {
    const text = buildEditPrompt({ paths: Object.keys(FILES), shown: { "lib/data.ts": FILES["lib/data.ts"] as string }, instruction: "Add a pie" });
    expect(text).toContain("- app/about/page.tsx");
    expect(text).toContain("=== lib/data.ts ===");
    expect(text).not.toContain("About the bakery");
    expect(text).toContain('"""\nAdd a pie\n"""');
    expect(text).not.toContain("previous answer");
    expect(buildEditPrompt({ paths: [], shown: {}, instruction: "x", feedback: "- bad" })).toContain("previous answer");
  });
});

describe("limits", () => {
  it("uses safe defaults, reads the environment, and ignores values above the ceiling", () => {
    expect(editCostCapMicroUsd({})).toBe(250_000);
    expect(editCostCapMicroUsd({}, "claude-opus-5.6")).toBe(500_000);
    expect(editCostCapMicroUsd({ MODE_A_EDIT_COST_CAP_USD: "0.5" }, "claude-opus-5.6")).toBe(500_000);
    expect(editCostCapMicroUsd({ MODE_A_EDIT_COST_CAP_USD: "0.5" })).toBe(500_000);
    expect(editCostCapMicroUsd({ MODE_A_EDIT_COST_CAP_USD: "999" })).toBe(2_000_000);
    expect(editCostCapMicroUsd({ MODE_A_EDIT_COST_CAP_USD: "abc" })).toBe(250_000);
    expect(maxEditsPerJob({})).toBe(40);
    expect(maxEditsPerJob({ MODE_A_MAX_EDITS_PER_JOB: "5000" })).toBe(200);
    expect(editMaxTokens({})).toBe(4000);
    expect(editMaxTokens({ MODE_A_EDIT_MAX_TOKENS: "99999" })).toBe(16_000);
  });
});

// ---------------------------------------------------------------------------------------------

const RATES = { inputUsdPerMTok: 3, outputUsdPerMTok: 15 };
const usage = (i: number, o: number) => ({ inputTokens: i, outputTokens: o, cacheWriteTokens: 0, cacheReadTokens: 0 });

function spec(): StoredBuildSpec {
  const r = validateBuildSpec("website", {
    app_name: "Flour and Salt", summary: "A bakery site.", views: [{ id: "view_home", title: "Home", purpose: "Welcome", elements: ["Hero"] }],
    data_types: [], features: [{ id: "feat_a", title: "Menu", description: "Shows it.", view_ids: ["view_home"] }], style: { mood: "warm" }, accounts: { needs_login: false },
  });
  if (!r.success) throw new Error("bad spec");
  return r.spec;
}

function fake(replies: Array<EditCallResult | Error>, seen: EditCallInput[] = []) {
  return async (input: EditCallInput): Promise<EditCallResult> => {
    seen.push(input);
    const next = replies.shift();
    if (next === undefined) throw new Error("no more replies");
    if (next instanceof Error) throw next;
    return next;
  };
}

const ok = (ops: EditOp[], u = usage(1000, 200)): EditCallResult => ({ summary: "Changed the heading.", note: undefined, ops, usage: u });

function input(call: ProposeInput["call"], overrides: Partial<ProposeInput> = {}): ProposeInput {
  return { target: "web", spec: spec(), files: FILES, instruction: "Change the heading", model: { apiModelId: "m", rates: RATES }, generator: undefined, maxTokens: 4000, capMicroUsd: 250_000, call, ...overrides };
}

describe("proposeEdit (fake model)", () => {
  it("returns a checked proposal with the files changed and the cost counted", async () => {
    const seen: EditCallInput[] = [];
    const result = await proposeEdit(input(fake([ok([replace("app/page.tsx", "Welcome to", "Hello from")])], seen)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attempts).toBe(1);
    expect(result.changes).toEqual([{ path: "app/page.tsx", action: "changed" }]);
    expect(result.costMicroUsd).toBe(1000 * 3 + 200 * 15);
    expect(seen[0]?.userContent).toContain("=== app/page.tsx ===");
    expect(seen[0]?.maxTokens).toBe(4000);
  });

  it("refuses an empty or too long request before any paid call", async () => {
    const seen: EditCallInput[] = [];
    for (const text of ["", "   ", "x".repeat(1001)]) {
      const result = await proposeEdit(input(fake([], seen), { instruction: text }));
      expect(result.ok ? "" : result.code).toBe("instruction_invalid");
    }
    expect(seen).toHaveLength(0);
    expect(cleanInstruction("  hi  ")).toBe("hi");
  });

  it("passes on the model's question when it proposes no change", async () => {
    const result = await proposeEdit(input(fake([{ summary: "", note: "Which page do you mean?", ops: [], usage: usage(500, 20) }])));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("edit_no_change");
    expect(result.message).toBe("Which page do you mean?");
    expect(result.costMicroUsd).toBe(500 * 3 + 20 * 15);
  });

  it("asks the model once to correct a change that does not apply, and adds up both calls", async () => {
    const seen: EditCallInput[] = [];
    const result = await proposeEdit(input(fake([ok([replace("app/page.tsx", "Nope", "x")]), ok([replace("app/page.tsx", "Welcome to", "Hello from")])], seen)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attempts).toBe(2);
    expect(seen[1]?.userContent).toContain("previous answer");
    expect(seen[1]?.userContent).toContain("not found");
    expect(result.usage).toEqual(usage(2000, 400));
  });

  it("gives up after one correction and keeps the spent tokens", async () => {
    const bad = ok([replace("app/page.tsx", "Nope", "x")]);
    const result = await proposeEdit(input(fake([bad, bad])));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("edit_invalid");
    expect(result.usage).toEqual(usage(2000, 400));
  });

  it("blames an edit for a problem it causes, not for one the project already had", async () => {
    const secret = "sk-ant-" + "a".repeat(30);
    const withSecret = { ...FILES, "lib/old.ts": `export const k = "${secret}";\n` };
    const harmless = await proposeEdit(input(fake([ok([replace("app/page.tsx", "Welcome to", "Hello from")])]), { files: withSecret }));
    expect(harmless.ok).toBe(true);
    const harmful = ok([replace("app/page.tsx", "Welcome to Flour and Salt", `Key ${secret}`)]);
    const seen: EditCallInput[] = [];
    const result = await proposeEdit(input(fake([harmful, ok([replace("app/page.tsx", "Welcome to", "Hello from")])], seen)));
    expect(result.ok).toBe(true);
    expect(seen[1]?.userContent).toContain("previous answer");
  });

  it("does not start a call that could pass the spending cap", async () => {
    const seen: EditCallInput[] = [];
    const result = await proposeEdit(input(fake([], seen), { capMicroUsd: 1000 }));
    expect(result.ok ? "" : result.code).toBe("edit_cost_cap");
    expect(seen).toHaveLength(0);
  });

  it("stops before the second call when the first used up the cap", async () => {
    const seen: EditCallInput[] = [];
    const first = ok([replace("app/page.tsx", "Nope", "x")], usage(60_000, 4_000));
    const result = await proposeEdit(input(fake([first, ok([replace("app/page.tsx", "Welcome to", "Hi")])], seen), { capMicroUsd: 300_000 }));
    expect(result.ok ? "" : result.code).toBe("edit_cost_cap");
    expect(seen).toHaveLength(1);
  });

  it("reports a failed model call with the tokens it already used", async () => {
    const error = Object.assign(new Error("The AI engine couldn't be reached."), { status: 502, code: "edit_upstream_error", usage: usage(300, 10) });
    const result = await proposeEdit(input(fake([error])));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect([result.status, result.code]).toEqual([502, "edit_upstream_error"]);
    expect(result.usage).toEqual(usage(300, 10));
  });

  it("will not let a fix touch fixed safety code, and says why to the model", async () => {
    const seen: EditCallInput[] = [];
    const files = { "lib/connectors.ts": "const limit = 1;\n", "lib/steps.ts": "export const steps = [];\n" };
    const attempt = ok([replace("lib/connectors.ts", "limit = 1", "limit = 1000000")]);
    const result = await proposeEdit(input(fake([attempt, attempt], seen), { target: "automation", files }));
    expect(result.ok).toBe(false);
    expect(seen[1]?.userContent).toContain("fixed safety code");
  });
});
