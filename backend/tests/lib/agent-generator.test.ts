import ts from "typescript";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { checkPlan, clearGenerators, getGenerator } from "../../src/codegen/generator";
import { registerBuiltinGenerators } from "../../src/codegen/generators";
import { agentGenerator } from "../../src/codegen/generators/agent";
import { agentToolsOf, snakeOf, toolHasOutsideEffect } from "../../src/codegen/generators/agent-names";
import { agentPlan } from "../../src/codegen/generators/agent-plan";
import { agentScaffold, configFile, packageJson } from "../../src/codegen/generators/agent-scaffold";
import { validateAgentFiles } from "../../src/codegen/generators/agent-validate";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";
import { errorsOf, isSafePath, validateFileSet, type GeneratedFile } from "../../src/codegen/validate-files";

/**
 * The agent generator (phase 15), pure parts. Nothing here calls a model, runs npm or starts Next.
 * One group of tests does run the generated agent loop and chat route: it compiles them with the
 * TypeScript compiler and runs them in a vm with a fake fetch, so the loop's behaviour (tool round,
 * limits, missing key) is checked for real. What these tests cannot show: that Next accepts the project,
 * and that the live model follows the rules.
 */

const baseTools = [
  { id: "tool_lookup_order", name: "lookup_order", description: "Finds an order by its number.", inputs: ["Order number"] },
  { id: "tool_send_email", name: "send_email", description: "Sends an email to the customer.", inputs: ["Email address", "Message"] },
];

function specWith(overrides: Record<string, unknown> = {}, agentOverrides: Record<string, unknown> = {}): StoredBuildSpec {
  const result = validateBuildSpec("agent", {
    app_name: "Shop Helper",
    summary: "Answers questions about orders and shipping.",
    views: [],
    data_types: [{ id: "data_order", name: "Order", fields: [{ name: "Order number", type: "text" }, { name: "Status", type: "choice" }], sample_rows: 3 }],
    features: [{ id: "feat_orders", title: "Order lookup", description: "Finds an order and says where it is.", view_ids: [] }],
    style: { mood: "friendly", primary_color: "#0f766e" },
    accounts: { needs_login: false },
    agent: { role: "A support agent for an online shop.", tools: baseTools, guardrails: ["Never share another customer's data.", "Never promise a refund."], ...agentOverrides },
    ...overrides,
  });
  if (!result.success) throw new Error(`test spec invalid: ${result.issues.join("; ")}`);
  return result.spec;
}

const asFiles = (map: Record<string, string>): GeneratedFile[] => Object.entries(map).map(([path, content]) => ({ path, content }));

function syntaxErrors(path: string, content: string): string[] {
  if (!/\.(?:ts|tsx)$/.test(path)) return [];
  const out = ts.transpileModule(content, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return (out.diagnostics ?? []).map((d) => `${path}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`);
}

const GOOD_KNOWLEDGE = `import type { Order } from "@/lib/types";

export const orderRows: Order[] = [
  { id: "order-1", orderNumber: "A100", status: "Shipped" },
  { id: "order-2", orderNumber: "A101", status: "Packed" },
  { id: "order-3", orderNumber: "A102", status: "Delivered" },
];
`;

const GOOD_TOOLS = `import type { AgentTool } from "@/lib/agent-types";
import { orderRows } from "@/lib/knowledge";

export const tools: AgentTool[] = [
  {
    name: "lookup_order",
    description: "Finds an order by its number.",
    inputSchema: { type: "object", properties: { order_number: { type: "string", description: "The order number" } }, required: ["order_number"] },
    run: (input) => {
      const number = typeof input.order_number === "string" ? input.order_number.trim() : "";
      if (number === "") return "Please give an order number.";
      const row = orderRows.find((r) => r.orderNumber.toLowerCase() === number.toLowerCase());
      return row === undefined ? "No order with that number." : "Order " + row.orderNumber + " is " + row.status + ".";
    },
  },
  {
    name: "send_email",
    description: "Sends an email to the customer.",
    inputSchema: {
      type: "object",
      properties: { email_address: { type: "string", description: "Email address" }, message: { type: "string", description: "Message" } },
      required: ["email_address", "message"],
    },
    run: (input) => {
      const to = typeof input.email_address === "string" ? input.email_address : "";
      return "Demo only: nothing was sent. I would have emailed " + to + ".";
    },
  },
];
`;

describe("names", () => {
  it("makes safe snake_case keys", () => {
    expect(snakeOf("Customer email", "x")).toBe("customer_email");
    expect(snakeOf("???", "input_1")).toBe("input_1");
    expect(snakeOf("2nd try", "input_1")).toBe("input_1_2nd_try");
  });

  it("keeps tool names and input keys unique", () => {
    const spec = specWith({}, {
      tools: [
        { id: "tool_a", name: "find_item", description: "Finds.", inputs: ["Name", "name", "NAME"] },
        { id: "tool_b", name: "find_item", description: "Finds again.", inputs: [] },
      ],
    });
    const tools = agentToolsOf(spec);
    expect(tools.map((t) => t.name)).toEqual(["find_item", "find_item_2"]);
    expect(tools[0]?.inputKeys).toEqual(["name", "name_2", "name_3"]);
  });

  it("flags tools that act outside the chat", () => {
    const [lookup, email] = agentToolsOf(specWith());
    expect(toolHasOutsideEffect(lookup!)).toBe(false);
    expect(toolHasOutsideEffect(email!)).toBe(true);
  });
});

describe("scaffold", () => {
  it("writes only safe paths and passes the general file checks", () => {
    const map = agentScaffold(specWith());
    for (const path of Object.keys(map)) expect(isSafePath(path)).toBe(true);
    expect(errorsOf(validateFileSet(asFiles(map)))).toEqual([]);
  });

  it("every TypeScript file parses, even with an awkward name", () => {
    const spec = specWith({ app_name: 'Bob\'s "Best" Helper\nline two', summary: 'Say "hi" \\ and `ticks` ${x}' });
    for (const [path, content] of Object.entries(agentScaffold(spec))) {
      expect(syntaxErrors(path, content)).toEqual([]);
    }
  });

  it("has no model SDK and no key in the project files", () => {
    const map = agentScaffold(specWith());
    const pkg = JSON.parse(packageJson(specWith())) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["next", "react", "react-dom"]);
    expect(map[".env.example"]).toContain("ANTHROPIC_API_KEY=\n");
    expect(map["lib/agent-loop.ts"]).toContain("process.env.ANTHROPIC_API_KEY");
  });

  it("keeps the rules off the browser: the chat component never imports the config", () => {
    const map = agentScaffold(specWith());
    expect(map["components/Chat.tsx"]).not.toContain("agent-config");
    expect(map["app/page.tsx"]).toContain("agent-config");
  });

  it("puts guardrails and the demo rule into the config", () => {
    const config = configFile(specWith());
    expect(config).toContain("Never promise a refund.");
    expect(configFile(specWith({}, { tools: [] }))).toContain("This is a demo version");
  });

  it("adds password protected real sending only for tools that send", () => {
    const send = { id: "tool_slack", name: "send_slack_note", description: "Sends a note to Slack.", inputs: ["note"] };
    const map = agentScaffold(specWith({}, { tools: [send] }));
    expect(map["lib/actions.ts"]).toContain("send_slack_note");
    expect(map["lib/agent-loop.ts"]).toContain("@/lib/actions");
    expect(map["proxy.ts"]).toContain("AGENT_PASSWORD");
    expect(map["app/api/cron/run/route.ts"]).toContain("CRON_SECRET");
    expect(syntaxErrors("route.ts", map["app/api/cron/run/route.ts"] ?? "")).toEqual([]);
    expect(map["vercel.json"]).toContain("/api/cron/run");
    expect(agentScaffold(specWith({}, { tools: [] }))["lib/actions.ts"]).toBeUndefined();
    expect(syntaxErrors("lib/actions.ts", map["lib/actions.ts"] ?? "")).toEqual([]);
  });

  it("adds a team file only when the spec has teammates", () => {
    const map = agentScaffold(specWith({}, { workers: [{ name: "Writer", job: "Writes replies." }] }));
    expect(map["lib/team.ts"]).toContain("Writer");
    expect(map["lib/agent-loop.ts"]).toContain("@/lib/team");
    expect(syntaxErrors("lib/team.ts", map["lib/team.ts"] ?? "")).toEqual([]);
    expect(agentScaffold(specWith())["lib/team.ts"]).toBeUndefined();
  });

  it("writes lib/types.ts only when the spec has data", () => {
    expect(agentScaffold(specWith())["lib/types.ts"]).toContain("export interface Order");
    expect(agentScaffold(specWith({ data_types: [] }))["lib/types.ts"]).toBeUndefined();
  });

  it("never writes lib/tools.ts itself (the model does)", () => {
    expect(agentScaffold(specWith())["lib/tools.ts"]).toBeUndefined();
  });
});

describe("plan", () => {
  it("plans knowledge then tools, and fits the scaffold", () => {
    const spec = specWith();
    const plan = agentPlan(spec);
    expect(plan.map((g) => g.key)).toEqual(["knowledge", "tools"]);
    expect(checkPlan(plan, Object.keys(agentScaffold(spec)))).toEqual([]);
    expect(plan[1]?.instructions).toContain('name "lookup_order"');
    expect(plan[1]?.instructions).toContain("order_number");
    expect(plan[1]?.instructions).toContain("Demo only:");
  });

  it("still plans a tools group for an agent with no tools and no data", () => {
    const spec = specWith({ data_types: [] }, { tools: [] });
    const plan = agentPlan(spec);
    expect(plan.map((g) => g.key)).toEqual(["tools"]);
    expect(plan[0]?.instructions).toContain("no tools");
    expect(checkPlan(plan, Object.keys(agentScaffold(spec)))).toEqual([]);
  });
});

describe("checks", () => {
  const spec = specWith();
  const good = asFiles({ "lib/knowledge.ts": GOOD_KNOWLEDGE, "lib/tools.ts": GOOD_TOOLS });
  const codes = (tools: string, knowledge = GOOD_KNOWLEDGE) =>
    validateAgentFiles(asFiles({ "lib/knowledge.ts": knowledge, "lib/tools.ts": tools }), spec).map((p) => p.code);

  it("accepts a realistic hand-written tools file with zero problems", () => {
    expect(validateAgentFiles(good, spec)).toEqual([]);
    expect(syntaxErrors("lib/tools.ts", GOOD_TOOLS)).toEqual([]);
    expect(syntaxErrors("lib/knowledge.ts", GOOD_KNOWLEDGE)).toEqual([]);
  });

  it("flags a network request, the environment, eval and timers", () => {
    expect(codes(GOOD_TOOLS + 'await fetch("https://x.test");')).toContain("network_in_tool");
    expect(codes(GOOD_TOOLS + "const k = process.env.KEY;")).toContain("env_in_tool");
    expect(codes(GOOD_TOOLS + 'eval("1");')).toContain("unsafe_code");
    expect(codes(GOOD_TOOLS + "setTimeout(() => 1, 5);")).toContain("timer_in_tool");
  });

  it("does not flag the plain word process in text", () => {
    expect(codes(GOOD_TOOLS.replace("Please give an order number.", "Could not process that."))).toEqual([]);
  });

  it("flags an import outside the allowed three", () => {
    expect(codes('import fs from "fs";\n' + GOOD_TOOLS)).toContain("unknown_dependency");
    expect(codes('import x from "lodash";\n' + GOOD_TOOLS)).toContain("unknown_dependency");
  });

  it("flags a missing tool and a missing export", () => {
    expect(codes(GOOD_TOOLS.replace('name: "lookup_order"', 'name: "other"'))).toContain("missing_tool");
    expect(codes("export const nothing = 1;")).toContain("missing_tools_export");
  });

  it("warns, but does not error, about an extra tool and an unlabelled outside action", () => {
    const problems = validateAgentFiles(asFiles({ "lib/knowledge.ts": GOOD_KNOWLEDGE, "lib/tools.ts": GOOD_TOOLS.replace(/Demo only/g, "Done") + '\n// name: "extra"\nconst z = { name: "extra" };' }), spec);
    expect(errorsOf(problems)).toEqual([]);
    expect(problems.map((p) => p.code)).toEqual(expect.arrayContaining(["effect_not_labelled", "extra_tool"]));
  });

  it("flags knowledge that lacks an export", () => {
    expect(codes(GOOD_TOOLS, "export const other = [];")).toContain("missing_data_export");
  });

  it("does not look at the files Synkrave writes itself (they use fetch and process.env)", () => {
    const files = asFiles(agentScaffold(spec));
    expect(validateAgentFiles(files, spec)).toEqual([]);
  });
});

describe("registry", () => {
  it("registers the agent generator for the target agent", () => {
    clearGenerators();
    registerBuiltinGenerators();
    expect(getGenerator("agent")).toBe(agentGenerator);
    expect(getGenerator("automation")?.target).toBe("automation");
    clearGenerators();
  });
});

// ---------------------------------------------------------------------------------------------
// Running the generated loop and route
// ---------------------------------------------------------------------------------------------

type Mod = Record<string, unknown>;

function compile(path: string, content: string): string {
  return ts.transpileModule(content, { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

/** Loads generated files as CommonJS in a vm. "@/x" resolves to another generated file or to a stub. */
function loader(files: Record<string, string>, stubs: Record<string, Mod>, globals: Record<string, unknown>) {
  const cache = new Map<string, Mod>();
  const load = (spec: string): Mod => {
    if (spec in stubs) return stubs[spec] as Mod;
    const path = spec.replace(/^@\//, "") + ".ts";
    const hit = cache.get(path);
    if (hit !== undefined) return hit;
    const source = files[path];
    if (source === undefined) throw new Error(`no generated file for ${spec}`);
    const module_ = { exports: {} as Mod };
    cache.set(path, module_.exports);
    const context = vm.createContext({ ...globals, module: module_, exports: module_.exports, require: load });
    vm.runInContext(compile(path, source), context);
    cache.set(path, module_.exports);
    return module_.exports;
  };
  return load;
}

interface Call { body: Record<string, unknown>; headers: Record<string, string> }

function fakeModel(replies: unknown[], calls: Call[]) {
  return async (_url: string, init: { body: string; headers: Record<string, string> }) => {
    calls.push({ body: JSON.parse(init.body) as Record<string, unknown>, headers: init.headers });
    const next = replies.shift();
    if (next === undefined) throw new Error("no more fake replies");
    if (next === "error") return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => next };
  };
}

const text = (t: string) => ({ content: [{ type: "text", text: t }], stop_reason: "end_turn" });
const useTool = (id: string, name: string, input: Record<string, unknown>) => ({ content: [{ type: "text", text: "Checking." }, { type: "tool_use", id, name, input }], stop_reason: "tool_use" });

function setup(replies: unknown[], env: Record<string, string> = { ANTHROPIC_API_KEY: "test-key" }) {
  const spec = specWith();
  const scaffold = agentScaffold(spec);
  const calls: Call[] = [];
  const toolRuns: Array<Record<string, unknown>> = [];
  const tools = [
    { name: "lookup_order", description: "d", inputSchema: { type: "object", properties: {}, required: [] }, run: (input: Record<string, unknown>) => { toolRuns.push(input); return "Order A100 is Shipped."; } },
    { name: "boom", description: "d", inputSchema: { type: "object", properties: {}, required: [] }, run: () => { throw new Error("secret detail"); } },
  ];
  const load = loader(
    { "lib/agent-config.ts": scaffold["lib/agent-config.ts"] as string, "lib/agent-loop.ts": scaffold["lib/agent-loop.ts"] as string, "app/api/chat/route.ts": scaffold["app/api/chat/route.ts"] as string },
    {
      "@/lib/tools": { tools },
      "@/lib/actions": { tools },
      "@/lib/agent-types": {},
      "next/server": { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    },
    { fetch: fakeModel(replies, calls), AbortSignal, process: { env }, console: { error: () => undefined }, Date, JSON, Map, Promise, String, Error },
  );
  return { load, calls, toolRuns };
}

describe("the generated agent loop (run in a vm with a fake model)", () => {
  const history = [{ role: "user", content: "Where is order A100?" }];

  it("answers directly when the model asks for no tool", async () => {
    const { load, calls } = setup([text("Hello!")]);
    const loop = load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    expect(await loop.runAgent(history)).toBe("Hello!");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers["x-api-key"]).toBe("test-key");
    expect(String(calls[0]?.body.system)).toContain("Never promise a refund.");
    expect(String(calls[0]?.body.system)).toContain("lookup_order, boom");
    expect(calls[0]?.body.max_tokens).toBe(1024);
  });

  it("runs a tool, sends the result back and returns the final answer", async () => {
    const { load, calls, toolRuns } = setup([useTool("t1", "lookup_order", { order_number: "A100" }), text("It is shipped.")]);
    const loop = load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    expect(await loop.runAgent(history)).toBe("It is shipped.");
    expect(toolRuns).toEqual([{ order_number: "A100" }]);
    const second = calls[1]?.body.messages as Array<{ role: string; content: unknown }>;
    expect(second).toHaveLength(3);
    expect(second[2]).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "Order A100 is Shipped.", is_error: false }] });
  });

  it("hides the details of a failing tool and an unknown tool from the model", async () => {
    const { load, calls } = setup([
      { content: [{ type: "tool_use", id: "a", name: "boom", input: {} }, { type: "tool_use", id: "b", name: "nope", input: {} }] },
      text("Sorry."),
    ]);
    const loop = load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    await loop.runAgent(history);
    const results = (calls[1]?.body.messages as Array<{ content: Array<{ content: string; is_error: boolean }> }>)[2]?.content;
    expect(results?.map((r) => [r.content, r.is_error])).toEqual([["The tool failed.", true], ["Unknown tool.", true]]);
  });

  it("stops after the tool round limit instead of looping forever", async () => {
    const replies = Array.from({ length: 10 }, (_, i) => useTool(`t${i}`, "lookup_order", {}));
    const { load, calls } = setup(replies);
    const loop = load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    expect(await loop.runAgent(history)).toContain("could not finish");
    expect(calls).toHaveLength(6);
  });

  it("refuses extra tool calls beyond the per-round limit", async () => {
    const many = { content: Array.from({ length: 6 }, (_, i) => ({ type: "tool_use", id: `x${i}`, name: "lookup_order", input: {} })) };
    const { load, calls, toolRuns } = setup([many, text("ok")]);
    const loop = load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    await loop.runAgent(history);
    expect(toolRuns).toHaveLength(4);
    const results = (calls[1]?.body.messages as Array<{ content: Array<{ is_error: boolean }> }>)[2]?.content;
    expect(results).toHaveLength(6);
    expect(results?.[5]?.is_error).toBe(true);
  });

  it("fails clearly without a key, and plainly when the model service errors", async () => {
    const noKey = setup([], {});
    const a = noKey.load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    await expect(a.runAgent(history)).rejects.toMatchObject({ status: 500 });
    const bad = setup(["error"]);
    const b = bad.load("@/lib/agent-loop") as { runAgent: (h: unknown) => Promise<string> };
    await expect(b.runAgent(history)).rejects.toMatchObject({ status: 502 });
  });
});

describe("the generated chat route (run in a vm with a fake model)", () => {
  const post = (route: { POST: (r: unknown) => Promise<{ body: Record<string, unknown>; status: number }> }, body: unknown, ip = "1.1.1.1") =>
    route.POST({ headers: { get: (name: string) => (name === "x-forwarded-for" ? ip : null) }, json: async () => body });

  it("answers a valid chat and rejects bad input with 400", async () => {
    const { load } = setup([text("Hi there")]);
    const route = load("@/app/api/chat/route") as unknown as Parameters<typeof post>[0];
    const ok = await post(route, { messages: [{ role: "user", content: "hi" }] });
    expect(JSON.parse(JSON.stringify(ok))).toEqual({ body: { reply: "Hi there" }, status: 200 });
    for (const bad of [null, {}, { messages: [] }, { messages: [{ role: "user", content: "" }] }, { messages: [{ role: "system", content: "x" }] }, { messages: [{ role: "assistant", content: "x" }] }, { messages: [{ role: "user", content: "a".repeat(4001) }] }, { messages: Array.from({ length: 21 }, () => ({ role: "user", content: "x" })) }]) {
      expect((await post(route, bad)).status).toBe(400);
    }
  });

  it("drops a leading assistant turn", async () => {
    const { load, calls } = setup([text("ok")]);
    const route = load("@/app/api/chat/route") as unknown as Parameters<typeof post>[0];
    await post(route, { messages: [{ role: "assistant", content: "Welcome" }, { role: "user", content: "hi" }] });
    expect((calls[0]?.body.messages as unknown[]).length).toBe(1);
  });

  it("limits one visitor to 20 requests per window, and not other visitors", async () => {
    const { load } = setup(Array.from({ length: 40 }, () => text("x")));
    const route = load("@/app/api/chat/route") as unknown as Parameters<typeof post>[0];
    for (let i = 0; i < 20; i += 1) expect((await post(route, { messages: [{ role: "user", content: "hi" }] })).status).toBe(200);
    expect((await post(route, { messages: [{ role: "user", content: "hi" }] })).status).toBe(429);
    expect((await post(route, { messages: [{ role: "user", content: "hi" }] }, "2.2.2.2")).status).toBe(200);
  });

  it("shows visitors a plain message, never the details", async () => {
    const { load } = setup(["error"]);
    const route = load("@/app/api/chat/route") as unknown as Parameters<typeof post>[0];
    const res = await post(route, { messages: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain("500");
  });
});
