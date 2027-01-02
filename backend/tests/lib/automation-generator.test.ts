import crypto from "node:crypto";
import vm from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkPlan, clearGenerators, getGenerator } from "../../src/codegen/generator";
import { registerBuiltinGenerators } from "../../src/codegen/generators";
import { automationGenerator } from "../../src/codegen/generators/automation";
import { parseSchedule } from "../../src/codegen/generators/automation-cron";
import { connectorKindOf, stepsOf, triggerRoutesOf } from "../../src/codegen/generators/automation-names";
import { automationPlan } from "../../src/codegen/generators/automation-plan";
import { automationScaffold, readme, vercelJson } from "../../src/codegen/generators/automation-scaffold";
import { validateAutomationFiles } from "../../src/codegen/generators/automation-validate";
import { validateBuildSpec, type StoredBuildSpec } from "../../src/codegen/spec-schema";
import { errorsOf, isSafePath, validateFileSet, type GeneratedFile } from "../../src/codegen/validate-files";

/**
 * The automation generator (phase 16), pure parts. Nothing here calls a model, runs npm or starts Next.
 * One group of tests runs the GENERATED connectors, workflow runner and routes: it compiles them with the
 * TypeScript compiler and runs them in a vm with a fake fetch. What these tests cannot show: that Next
 * accepts the project, that Vercel cron calls the routes as described, that the Resend request is
 * accepted (the Resend format was not checked against its current documentation), and that the live
 * model follows the rules.
 */

const baseSteps = [
  { id: "step_read", title: "Read the order", action: "Read the order number and customer from the data sent in." },
  { id: "step_notify", title: "Tell the team", action: "Post a message to the team channel.", connector: "Slack" },
  { id: "step_sheet", title: "Add to the sheet", action: "Add a row.", connector: "Google Sheets" },
];

function specWith(automation: Record<string, unknown> = {}, overrides: Record<string, unknown> = {}): StoredBuildSpec {
  const result = validateBuildSpec("automation", {
    app_name: "Order Alerts",
    summary: "Tells the team when a new order arrives.",
    views: [],
    data_types: [],
    features: [{ id: "feat_alert", title: "Alert", description: "Posts a message for each order.", view_ids: [] }],
    style: { mood: "plain" },
    accounts: { needs_login: false },
    automation: {
      triggers: [
        { id: "trg_order", type: "webhook", description: "A new order arrives" },
        { id: "trg_morning", type: "schedule", description: "Every morning", schedule: "every weekday at 9am" },
      ],
      steps: baseSteps,
      ...automation,
    },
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

const GOOD_STEPS = `import type { AutomationStep } from "@/lib/automation-types";

export const steps: AutomationStep[] = [
  {
    id: "step_read",
    title: "Read the order",
    run: (ctx) => {
      const payload = ctx.trigger.payload;
      const record = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
      const number = typeof record.order === "string" ? record.order.slice(0, 40) : "";
      if (number === "") throw new Error("The data has no order number.");
      return { status: "done", output: "Order " + number };
    },
  },
  {
    id: "step_notify",
    title: "Tell the team",
    run: async (ctx) => {
      const reply = await ctx.connectors.slack("New order. " + (ctx.results.step_read?.output ?? ""));
      return { status: "done", output: reply };
    },
  },
  {
    id: "step_sheet",
    title: "Add to the sheet",
    run: () => ({ status: "skipped", output: "Google Sheets is not supported in this version." }),
  },
];
`;

describe("schedule text", () => {
  it("understands common phrasings", () => {
    expect(parseSchedule("every weekday at 9am")).toEqual({ cron: "0 9 * * 1-5", exact: true });
    expect(parseSchedule("Daily at 6:30 pm")).toEqual({ cron: "30 18 * * *", exact: true });
    expect(parseSchedule("every 15 minutes")).toEqual({ cron: "*/15 * * * *", exact: true });
    expect(parseSchedule("every 2 hours")).toEqual({ cron: "0 */2 * * *", exact: true });
    expect(parseSchedule("hourly")).toEqual({ cron: "0 * * * *", exact: true });
    expect(parseSchedule("every Monday at 8:00")).toEqual({ cron: "0 8 * * 1", exact: true });
    expect(parseSchedule("0 12 * * 1-5")).toEqual({ cron: "0 12 * * 1-5", exact: true });
    expect(parseSchedule("12am daily")).toEqual({ cron: "0 0 * * *", exact: true });
  });

  it("uses a default and says it is not exact when it cannot tell", () => {
    expect(parseSchedule("daily")).toEqual({ cron: "0 9 * * *", exact: false });
    expect(parseSchedule("every weekday")).toEqual({ cron: "0 9 * * 1-5", exact: false });
    expect(parseSchedule("monthly on the first")).toEqual({ cron: "0 9 * * *", exact: false });
    expect(parseSchedule("every 90 minutes")).toEqual({ cron: "0 9 * * *", exact: false });
    expect(parseSchedule("")).toEqual({ cron: "0 9 * * *", exact: false });
  });
});

describe("names", () => {
  it("picks a connector from the hint, then from the action, and never invents one", () => {
    expect(connectorKindOf("Slack", "x")).toBe("slack");
    expect(connectorKindOf("Discord webhook", "x")).toBe("discord");
    expect(connectorKindOf("Telegram", "x")).toBe("telegram");
    expect(connectorKindOf(undefined, "Summarise the request")).toBe("ai");
    expect(connectorKindOf("email", "x")).toBe("email");
    expect(connectorKindOf("REST API", "x")).toBe("http");
    expect(connectorKindOf("Google Sheets", "Add a row")).toBe("unsupported");
    expect(connectorKindOf("Gmail", "x")).toBe("unsupported");
    expect(connectorKindOf(undefined, "Send a message to Slack")).toBe("slack");
    expect(connectorKindOf(undefined, "Add up the totals")).toBe("none");
  });

  it("gives every trigger its own route", () => {
    const routes = triggerRoutesOf(specWith());
    expect(routes.map((r) => [r.type, r.path, r.file])).toEqual([
      ["webhook", "/api/trigger/order", "app/api/trigger/order/route.ts"],
      ["schedule", "/api/cron/morning", "app/api/cron/morning/route.ts"],
    ]);
    expect(routes[1]?.cron).toBe("0 9 * * 1-5");
  });

  it("treats an event trigger like a webhook", () => {
    const spec = specWith({ triggers: [{ id: "trg_new", type: "event", description: "Something happens" }] });
    expect(triggerRoutesOf(spec)[0]?.path).toBe("/api/trigger/new");
  });

  it("lists the steps with their connector kind", () => {
    expect(stepsOf(specWith()).map((s) => s.kind)).toEqual(["none", "slack", "unsupported"]);
  });
});

describe("scaffold", () => {
  it("writes only safe paths and passes the general file checks", () => {
    const map = automationScaffold(specWith());
    for (const path of Object.keys(map)) expect(isSafePath(path)).toBe(true);
    expect(errorsOf(validateFileSet(asFiles(map)))).toEqual([]);
  });

  it("every TypeScript file parses, even with an awkward name", () => {
    const spec = specWith({}, { app_name: 'Bob\'s "Best" Alerts\nline two', summary: 'Say "hi" \\ and `ticks` ${x}' });
    for (const [path, content] of Object.entries(automationScaffold(spec))) expect(syntaxErrors(path, content)).toEqual([]);
  });

  it("has one route per trigger and a cron entry only for schedules", () => {
    const map = automationScaffold(specWith());
    expect(map["app/api/trigger/order/route.ts"]).toContain('const TRIGGER = {"id":"trg_order","type":"webhook"};');
    expect(map["app/api/cron/morning/route.ts"]).toContain("export async function GET");
    expect(JSON.parse(map["vercel.json"] as string)).toEqual({ crons: [{ path: "/api/cron/morning", schedule: "0 9 * * 1-5" }] });
    const noSchedule = specWith({ triggers: [{ id: "trg_order", type: "webhook", description: "A new order arrives" }] });
    expect(vercelJson(noSchedule)).toBeUndefined();
    expect(automationScaffold(noSchedule)["vercel.json"]).toBeUndefined();
  });

  it("has no dependencies beyond Next and React, and empty secrets in .env.example", () => {
    const map = automationScaffold(specWith());
    const pkg = JSON.parse(map["package.json"] as string) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["next", "react", "react-dom"]);
    for (const line of (map[".env.example"] as string).split("\n")) {
      if (/^[A-Z_]+=/.test(line)) expect(line.endsWith("=")).toBe(true);
    }
  });

  it("never writes lib/steps.ts itself (the model does)", () => {
    expect(automationScaffold(specWith())["lib/steps.ts"]).toBeUndefined();
  });

  it("tells the customer about dry run, secrets, unsupported services and a schedule it could not read", () => {
    const text = readme(specWith({ triggers: [{ id: "trg_x", type: "schedule", description: "Sometimes", schedule: "when the moon is full" }, { id: "trg_order", type: "webhook", description: "A new order arrives" }] }));
    expect(text).toContain("AUTOMATION_LIVE=1");
    expect(text).toContain("x-webhook-secret");
    expect(text).toContain("could not be fully understood");
    expect(text).toContain("has no connector in this version");
    expect(text).toContain("verified in Resend");
  });

  it("points at the real Resend endpoint", () => {
    expect(automationScaffold(specWith())["lib/connectors.ts"]).toContain("https://api.resend.com/emails");
  });
});

describe("plan", () => {
  it("is one group that fits the scaffold, with ids, titles and connectors", () => {
    const spec = specWith();
    const plan = automationPlan(spec);
    expect(plan.map((g) => g.key)).toEqual(["steps"]);
    expect(checkPlan(plan, Object.keys(automationScaffold(spec)))).toEqual([]);
    expect(plan[0]?.instructions).toContain('id "step_notify"');
    expect(plan[0]?.instructions).toContain("ctx.connectors.slack");
    expect(plan[0]?.instructions).toContain("must be skipped");
  });
});

describe("checks", () => {
  const spec = specWith();
  const codes = (content: string) => validateAutomationFiles(asFiles({ "lib/steps.ts": content }), spec).map((p) => p.code);

  it("accepts a realistic hand-written steps file with zero problems", () => {
    expect(validateAutomationFiles(asFiles({ "lib/steps.ts": GOOD_STEPS }), spec)).toEqual([]);
    expect(syntaxErrors("lib/steps.ts", GOOD_STEPS)).toEqual([]);
  });

  it("flags direct network access, the environment, eval and timers", () => {
    expect(codes(GOOD_STEPS + 'await fetch("https://x.test");')).toContain("network_in_step");
    expect(codes(GOOD_STEPS + "const k = process.env.KEY;")).toContain("env_in_step");
    expect(codes(GOOD_STEPS + 'eval("1");')).toContain("unsafe_code");
    expect(codes(GOOD_STEPS + "setTimeout(() => 1, 5);")).toContain("timer_in_step");
  });

  it("flags other imports, a missing export and a missing step", () => {
    expect(codes('import x from "lodash";\n' + GOOD_STEPS)).toContain("unknown_dependency");
    expect(codes("export const nothing = 1;")).toContain("missing_steps_export");
    expect(codes(GOOD_STEPS.replace('id: "step_notify"', 'id: "step_other"'))).toContain("missing_step");
  });

  it("warns, but does not error, about an unused connector, an unskipped service and an extra step", () => {
    const changed = GOOD_STEPS.replace("ctx.connectors.slack", "ctx.results.x").replace("skipped", "done") + '\nconst z = { id: "step_extra" };';
    const problems = validateAutomationFiles(asFiles({ "lib/steps.ts": changed }), spec);
    expect(errorsOf(problems)).toEqual([]);
    expect(problems.map((p) => p.code)).toEqual(expect.arrayContaining(["connector_not_used", "unsupported_not_skipped", "extra_step"]));
  });

  it("does not look at the files Synkrave writes itself (they use fetch and process.env)", () => {
    expect(validateAutomationFiles(asFiles(automationScaffold(spec)), spec)).toEqual([]);
  });
});

describe("registry", () => {
  it("registers the automation generator for the target automation", () => {
    clearGenerators();
    registerBuiltinGenerators();
    expect(getGenerator("automation")).toBe(automationGenerator);
    clearGenerators();
  });
});

// ---------------------------------------------------------------------------------------------
// Running the generated connectors, runner and routes
// ---------------------------------------------------------------------------------------------

type Mod = Record<string, unknown>;

function compile(path: string, content: string): string {
  return ts.transpileModule(content, { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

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
    vm.runInContext(compile(path, source), vm.createContext({ ...globals, module: module_, exports: module_.exports, require: load }));
    cache.set(path, module_.exports);
    return module_.exports;
  };
  return load;
}

interface Sent { url: string; init: { method: string; headers: Record<string, string>; body?: string; redirect?: string } }

function setup(env: Record<string, string>, steps: unknown, replies: Array<{ ok: boolean; status: number; text: string }> = []) {
  const map = automationScaffold(specWith());
  const sent: Sent[] = [];
  const fetchFake = async (url: string, init: Sent["init"]) => {
    sent.push({ url, init });
    const reply = replies.shift() ?? { ok: true, status: 200, text: "ok" };
    return { ok: reply.ok, status: reply.status, text: async () => reply.text };
  };
  const files: Record<string, string> = {};
  for (const path of ["lib/connectors.ts", "lib/workflow.ts", "app/api/trigger/order/route.ts", "app/api/cron/morning/route.ts"]) files[path] = map[path] as string;
  const load = loader(
    files,
    {
      "@/lib/steps": { steps },
      "@/lib/automation-types": {},
      "node:crypto": crypto as unknown as Mod,
      "next/server": { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    },
    { fetch: fetchFake, AbortSignal, process: { env }, URL, Buffer, setTimeout, clearTimeout, Promise, Date, JSON, Error, String, console: { error: () => undefined } },
  );
  return { load, sent };
}

type Connectors = {
  http: (a: { method: "GET" | "POST"; url: string; body?: unknown }) => Promise<string>;
  slack: (t: string) => Promise<string>;
  discord: (t: string) => Promise<string>;
  email: (a: { to: string; subject: string; text: string }) => Promise<string>;
};
const connectorsOf = (load: (s: string) => Mod, dryRun: boolean) => (load("@/lib/connectors") as unknown as { makeConnectors: (d: boolean) => Connectors }).makeConnectors(dryRun);

describe("the generated connectors (run in a vm with a fake fetch)", () => {
  const live = { AUTOMATION_LIVE: "1", SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T/B/x", DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/x", RESEND_API_KEY: "rk", RESEND_FROM: "a@b.test", HTTP_ALLOWED_HOSTS: "api.example.com, Other.example.org" };

  it("only reports what it would send in a dry run, and sends nothing", async () => {
    const { load, sent } = setup(live, []);
    const c = connectorsOf(load, true);
    expect(await c.slack("hello")).toContain("[dry run]");
    expect(await c.discord("hello")).toContain("[dry run]");
    expect(await c.email({ to: "x@y.test", subject: "s", text: "t" })).toContain("[dry run]");
    expect(await c.http({ method: "POST", url: "https://api.example.com/hook", body: { a: 1 } })).toContain("[dry run]");
    expect(sent).toHaveLength(0);
  });

  it("runs as a dry run unless AUTOMATION_LIVE is exactly 1", () => {
    const { load } = setup({ AUTOMATION_LIVE: "true" }, []);
    expect((load("@/lib/connectors") as unknown as { isLive: () => boolean }).isLive()).toBe(false);
    const on = setup({ AUTOMATION_LIVE: "1" }, []);
    expect((on.load("@/lib/connectors") as unknown as { isLive: () => boolean }).isLive()).toBe(true);
  });

  it("sends Slack text escaped, so it cannot ping a whole channel", async () => {
    const { load, sent } = setup(live, []);
    await connectorsOf(load, false).slack("<!channel> a & b");
    expect(JSON.parse(sent[0]?.init.body ?? "{}")).toEqual({ text: "&lt;!channel&gt; a &amp; b" });
    expect(sent[0]?.url).toBe(live.SLACK_WEBHOOK_URL);
  });

  it("sends Discord text with mentions switched off and cut to the limit", async () => {
    const { load, sent } = setup(live, []);
    await connectorsOf(load, false).discord("x".repeat(5000));
    const body = JSON.parse(sent[0]?.init.body ?? "{}") as { content: string; allowed_mentions: unknown };
    expect(body.content).toHaveLength(1900);
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });

  it("refuses a webhook address that is missing or points somewhere else", async () => {
    await expect(connectorsOf(setup({ AUTOMATION_LIVE: "1" }, []).load, false).slack("x")).rejects.toMatchObject({ message: "SLACK_WEBHOOK_URL is not set." });
    const wrong = setup({ ...live, SLACK_WEBHOOK_URL: "https://evil.test/hook" }, []);
    await expect(connectorsOf(wrong.load, false).slack("x")).rejects.toMatchObject({ message: "SLACK_WEBHOOK_URL does not look like a valid webhook address." });
    expect(wrong.sent).toHaveLength(0);
  });

  it("lets the request connector reach only listed https hosts", async () => {
    const { load, sent } = setup(live, []);
    const c = connectorsOf(load, false);
    expect(await c.http({ method: "GET", url: "https://api.example.com/a" })).toBe("OK 200: ok");
    expect(sent[0]?.init.redirect).toBe("manual");
    for (const url of ["http://api.example.com/a", "https://unlisted.example.com/a", "https://localhost/a", "https://127.0.0.1/a", "https://[::1]/a", "https://intranet/a", "https://user:pw@api.example.com/a", "not a url"]) {
      await expect(c.http({ method: "GET", url })).rejects.toMatchObject({ message: expect.anything() });
    }
    expect(sent).toHaveLength(1);
  });

  it("refuses every host when HTTP_ALLOWED_HOSTS is empty", async () => {
    const { load } = setup({ AUTOMATION_LIVE: "1" }, []);
    await expect(connectorsOf(load, false).http({ method: "GET", url: "https://api.example.com/a" })).rejects.toMatchObject({ message: "The host api.example.com is not in HTTP_ALLOWED_HOSTS." });
  });

  it("reports a failed request by status only, never the body", async () => {
    const { load } = setup(live, [], [{ ok: false, status: 403, text: "secret detail" }]);
    await expect(connectorsOf(load, false).slack("x")).rejects.toMatchObject({ message: "The request failed with status 403." });
  });

  it("sends an email through Resend with the key in a header and checks the address", async () => {
    const { load, sent } = setup(live, []);
    const c = connectorsOf(load, false);
    await c.email({ to: "x@y.test", subject: "Line one\nline two", text: "Body" });
    expect(sent[0]?.url).toBe("https://api.resend.com/emails");
    expect(sent[0]?.init.headers.authorization).toBe("Bearer rk");
    expect(JSON.parse(sent[0]?.init.body ?? "{}")).toEqual({ from: "a@b.test", to: ["x@y.test"], subject: "Line one line two", text: "Body" });
    await expect(c.email({ to: "a@b.test, c@d.test", subject: "s", text: "t" })).rejects.toMatchObject({ message: "That is not a valid email address." });
    const noKey = setup({ AUTOMATION_LIVE: "1" }, []);
    await expect(connectorsOf(noKey.load, false).email({ to: "x@y.test", subject: "s", text: "t" })).rejects.toMatchObject({ message: "RESEND_API_KEY and RESEND_FROM must be set." });
  });
});

describe("the generated workflow runner (run in a vm)", () => {
  const run = async (steps: unknown, payload: unknown = null, force = false, env: Record<string, string> = { AUTOMATION_LIVE: "1" }) => {
    const { load } = setup(env, steps);
    const workflow = load("@/lib/workflow") as unknown as { runWorkflow: (t: unknown, p: unknown, f: boolean) => Promise<{ ok: boolean; dryRun: boolean; steps: Array<{ id: string; status: string; output: string }> }> };
    return JSON.parse(JSON.stringify(await workflow.runWorkflow({ id: "trg_order", type: "webhook" }, payload, force))) as { ok: boolean; dryRun: boolean; steps: Array<{ id: string; status: string; output: string }> };
  };

  it("runs the steps in order and hands earlier results to later steps", async () => {
    const report = await run([
      { id: "a", title: "A", run: () => ({ status: "done", output: "first" }) },
      { id: "b", title: "B", run: (ctx: { results: Record<string, { output: string }>; trigger: { payload: string } }) => ({ status: "done", output: ctx.results.a?.output + " then " + ctx.trigger.payload }) },
    ], "data");
    expect(report.ok).toBe(true);
    expect(report.steps.map((s) => [s.id, s.status, s.output])).toEqual([["a", "done", "first"], ["b", "done", "first then data"]]);
  });

  it("stops at the first failure and keeps the reason short and plain", async () => {
    const report = await run([
      { id: "a", title: "A", run: () => { throw new Error("no order number"); } },
      { id: "b", title: "B", run: () => ({ status: "done", output: "never" }) },
    ]);
    expect(report.ok).toBe(false);
    expect(report.steps.map((s) => [s.id, s.status, s.output])).toEqual([["a", "failed", "no order number"]]);
  });

  it("fails a step that returns something that is not a result", async () => {
    const report = await run([{ id: "a", title: "A", run: () => "just text" }]);
    expect(report.steps[0]?.status).toBe("failed");
  });

  it("counts a skipped step as fine and goes on", async () => {
    const report = await run([
      { id: "a", title: "A", run: () => ({ status: "skipped", output: "not supported" }) },
      { id: "b", title: "B", run: () => ({ status: "done", output: "ok" }) },
    ]);
    expect(report.ok).toBe(true);
    expect(report.steps.map((s) => s.status)).toEqual(["skipped", "done"]);
  });

  it("cuts long outputs", async () => {
    const report = await run([{ id: "a", title: "A", run: () => ({ status: "done", output: "x".repeat(5000) }) }]);
    expect(report.steps[0]?.output).toHaveLength(1000);
  });

  it("is a dry run unless live, and a forced dry run wins even when live", async () => {
    const step = [{ id: "a", title: "A", run: () => ({ status: "done", output: "ok" }) }];
    expect((await run(step, null, false, {})).dryRun).toBe(true);
    expect((await run(step, null, false, { AUTOMATION_LIVE: "1" })).dryRun).toBe(false);
    expect((await run(step, null, true, { AUTOMATION_LIVE: "1" })).dryRun).toBe(true);
  });
});

describe("the generated trigger routes (run in a vm)", () => {
  type Res = { body: Record<string, unknown>; status: number };
  const call = (route: Record<string, unknown>, method: "POST" | "GET", init: { headers?: Record<string, string>; text?: string; url?: string }): Promise<Res> => {
    const headers = init.headers ?? {};
    const request = { url: init.url ?? "https://x.test/api", headers: { get: (n: string) => headers[n] ?? null }, text: async () => init.text ?? "" };
    return (route[method] as (r: unknown) => Promise<Res>)(request);
  };
  const okStep = [{ id: "a", title: "A", run: (ctx: { trigger: { payload: unknown } }) => ({ status: "done", output: JSON.stringify(ctx.trigger.payload) }) }];

  it("refuses to run when no secret is set, and when the secret is wrong", async () => {
    const none = setup({}, okStep).load("@/app/api/trigger/order/route") as Record<string, unknown>;
    expect((await call(none, "POST", {})).status).toBe(500);
    const route = setup({ WEBHOOK_SECRET: "s3cret" }, okStep).load("@/app/api/trigger/order/route") as Record<string, unknown>;
    expect((await call(route, "POST", {})).status).toBe(401);
    expect((await call(route, "POST", { headers: { "x-webhook-secret": "wrong" } })).status).toBe(401);
    expect((await call(route, "POST", { headers: { "x-webhook-secret": "s3cret-and-more" } })).status).toBe(401);
  });

  it("runs with the right secret, passes JSON or plain text as the payload, and is a dry run by default", async () => {
    const route = setup({ WEBHOOK_SECRET: "s3cret" }, okStep).load("@/app/api/trigger/order/route") as Record<string, unknown>;
    const headers = { "x-webhook-secret": "s3cret" };
    const json = await call(route, "POST", { headers, text: '{"order":"A1"}' });
    expect(JSON.parse(JSON.stringify(json))).toMatchObject({ status: 200, body: { ok: true, dryRun: true, steps: [{ output: '{"order":"A1"}' }] } });
    const plain = await call(route, "POST", { headers, text: "hello there" });
    expect(JSON.parse(JSON.stringify(plain)).body.steps[0].output).toBe('"hello there"');
  });

  it("rejects a body over the size limit and honours ?dryRun=1 when live", async () => {
    const route = setup({ WEBHOOK_SECRET: "s", AUTOMATION_LIVE: "1" }, okStep).load("@/app/api/trigger/order/route") as Record<string, unknown>;
    const headers = { "x-webhook-secret": "s" };
    expect((await call(route, "POST", { headers, text: "x".repeat(100001) })).status).toBe(413);
    expect(JSON.parse(JSON.stringify(await call(route, "POST", { headers, text: "{}" }))).body.dryRun).toBe(false);
    expect(JSON.parse(JSON.stringify(await call(route, "POST", { headers, text: "{}", url: "https://x.test/api?dryRun=1" }))).body.dryRun).toBe(true);
  });

  it("answers 500 when a step fails", async () => {
    const failing = [{ id: "a", title: "A", run: () => { throw new Error("boom"); } }];
    const route = setup({ WEBHOOK_SECRET: "s" }, failing).load("@/app/api/trigger/order/route") as Record<string, unknown>;
    expect((await call(route, "POST", { headers: { "x-webhook-secret": "s" } })).status).toBe(500);
  });

  it("protects the schedule route with a bearer secret", async () => {
    const none = setup({}, okStep).load("@/app/api/cron/morning/route") as Record<string, unknown>;
    expect((await call(none, "GET", {})).status).toBe(500);
    const route = setup({ CRON_SECRET: "c" }, okStep).load("@/app/api/cron/morning/route") as Record<string, unknown>;
    expect((await call(route, "GET", {})).status).toBe(401);
    expect((await call(route, "GET", { headers: { authorization: "c" } })).status).toBe(401);
    const ok = JSON.parse(JSON.stringify(await call(route, "GET", { headers: { authorization: "Bearer c" } })));
    expect(ok).toMatchObject({ status: 200, body: { ok: true, dryRun: true } });
    expect(ok.body.steps[0].output).toBe("null");
  });
});
