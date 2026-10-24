"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useLogin, useLogout, useRegister } from "@/hooks/use-auth-actions";
import { sessionQueryKey, useSession } from "@/hooks/use-session";
import { ApiError, apiFetch, WEB_CLIENT_HEADER } from "@/lib/api/client";

interface LogEntry {
  id: number;
  at: string;
  label: string;
  ok: boolean;
  summary: string;
  detail: string;
}

interface TemplateRow {
  id: string;
  title: string;
  category: string;
  minTier: string;
  promptMode: string;
  locked: boolean;
}

interface TemplatesResponse {
  templates: TemplateRow[];
}

interface GenerateResponse {
  success: boolean;
  generationId: string;
  model: string;
  usable: boolean;
  blueprint: unknown;
}

interface StartResponse {
  success: boolean;
  generationId: string;
  status: "pending";
  model: string;
  pollAfterMs: number;
}

interface StatusResponse {
  success: boolean;
  status: "pending" | "completed" | "failed";
  generationId: string;
  message?: string;
  usable?: boolean;
  model?: string;
  blueprint?: unknown;
}

const POLL_EVERY_MS = 2000;
const POLL_GIVE_UP_MS = 6 * 60 * 1000;
const MAX_POLL_ERRORS_IN_A_ROW = 5;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const INPUT = "w-full rounded-md border bg-background px-3 py-2 text-base";
const SECTION = "space-y-3 rounded-lg border p-4";

// Lets us read window.location without a mount effect and without a hydration mismatch.
function useOrigin(): string {
  return useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
}

function describeError(error: unknown): { summary: string; detail: string } {
  if (error instanceof ApiError) {
    const parts = [`code: ${error.code}`, `message: ${error.message}`];
    if (error.requestId !== undefined) parts.push(`request id: ${error.requestId}`);
    if (error.retryAfterSeconds !== undefined) parts.push(`retry after: ${error.retryAfterSeconds}s`);
    return { summary: `HTTP ${error.status} ${error.code}`, detail: parts.join("\n") };
  }
  return { summary: "unexpected error", detail: String(error) };
}

export function DiagnosticsClient() {
  const origin = useOrigin();
  const queryClient = useQueryClient();
  const session = useSession();
  const login = useLogin();
  const register = useRegister();
  const logout = useLogout();

  const [log, setLog] = useState<LogEntry[]>([]);
  const nextId = useRef(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [prompt, setPrompt] = useState("A one page website for a small neighbourhood bakery.");
  const [schemaV2, setSchemaV2] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [asyncRunning, setAsyncRunning] = useState(false);
  const [asyncElapsed, setAsyncElapsed] = useState(0);

  const host = origin.replace(/^https?:\/\//, "");
  // The backend only trusts "synkrave-*-<team slug>.vercel.app". The bare project alias has no slug.
  const untrustedHost = host === "synkrave-web.vercel.app";

  function add(label: string, ok: boolean, summary: string, detail: string) {
    const entry: LogEntry = {
      id: nextId.current++,
      at: new Date().toLocaleTimeString(),
      label,
      ok,
      summary,
      detail,
    };
    setLog((current) => [entry, ...current].slice(0, 30));
  }

  /** Raw GET that shows exactly what came back: status, content type, request id, body start. */
  async function probe(label: string, path: string) {
    const started = performance.now();
    try {
      const response = await fetch(path, {
        headers: { Accept: "application/json", [WEB_CLIENT_HEADER]: "web" },
        credentials: "same-origin",
        cache: "no-store",
      });
      const text = await response.text();
      const ms = Math.round(performance.now() - started);
      const type = response.headers.get("content-type") ?? "none";
      const requestId = response.headers.get("x-request-id") ?? "none";
      const looksLikeBackend = type.includes("application/json");
      add(
        label,
        response.ok && looksLikeBackend,
        `HTTP ${response.status}, ${ms} ms, ${type}${looksLikeBackend ? "" : "  (NOT JSON: rewrite probably failed)"}`,
        `request id: ${requestId}\n${text.slice(0, 600)}`,
      );
    } catch (error) {
      add(label, false, "network error", String(error));
    }
  }

  async function run<T>(label: string, action: () => Promise<T>, describeOk: (value: T) => string) {
    const started = performance.now();
    try {
      const value = await action();
      const ms = Math.round(performance.now() - started);
      add(label, true, `OK, ${ms} ms`, describeOk(value));
    } catch (error) {
      const { summary, detail } = describeError(error);
      add(label, false, summary, detail);
    }
  }

  async function loadTemplates() {
    await run(
      "GET /api/templates",
      async () => {
        const result = await apiFetch<TemplatesResponse>("/api/templates");
        setTemplates(result.templates);
        const firstOpen = result.templates.find((template) => !template.locked);
        setTemplateId((current) => (current === "" ? (firstOpen?.id ?? "") : current));
        return result;
      },
      (result) => `${result.templates.length} templates`,
    );
  }

  async function generate() {
    setGenerating(true);
    setElapsed(0);
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    try {
      await run(
        "POST /api/generate",
        () =>
          apiFetch<GenerateResponse>("/api/generate", {
            method: "POST",
            body: {
              templateId,
              ...(prompt.trim() !== "" ? { prompt: prompt.trim() } : {}),
              ...(schemaV2 ? { schemaVersion: 2 } : {}),
            },
          }),
        (result) =>
          `took ${Math.round((Date.now() - started) / 1000)} s\nusable: ${String(result.usable)}\nmodel: ${result.model}\ngeneration id: ${result.generationId}\nblueprint size: ${JSON.stringify(result.blueprint).length} characters`,
      );
    } finally {
      clearInterval(timer);
      setGenerating(false);
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    }
  }

  /**
   * Test 6: async generation. Start (fast 202), then poll the status route every 2 s until the run
   * is completed or failed. Reads the credit balance before and after to check the refund.
   */
  async function generateAsync() {
    setAsyncRunning(true);
    setAsyncElapsed(0);
    const startedAt = Date.now();
    const timer = setInterval(() => setAsyncElapsed(Math.round((Date.now() - startedAt) / 1000)), 1000);
    const before = session.data?.credits?.remaining ?? null;

    try {
      let generationId: string;
      const startClock = performance.now();
      try {
        const queued = await apiFetch<StartResponse>("/api/generate/start", {
          method: "POST",
          body: {
            templateId,
            ...(prompt.trim() !== "" ? { prompt: prompt.trim() } : {}),
            ...(schemaV2 ? { schemaVersion: 2 } : {}),
          },
        });
        generationId = queued.generationId;
        add(
          "POST /api/generate/start",
          true,
          `queued in ${Math.round(performance.now() - startClock)} ms (should be well under 1 s)`,
          `generation id: ${generationId}\nmodel: ${queued.model}\ncredits before: ${before === null ? "none (free plan)" : before}`,
        );
      } catch (error) {
        const { summary, detail } = describeError(error);
        add("POST /api/generate/start", false, summary, detail);
        return;
      }

      let polls = 0;
      let errorsInARow = 0;
      let final: StatusResponse | null = null;
      let lastProblem = "";

      while (Date.now() - startedAt < POLL_GIVE_UP_MS) {
        await sleep(POLL_EVERY_MS);
        polls += 1;
        try {
          const status = await apiFetch<StatusResponse>(`/api/generate/${generationId}/status`);
          errorsInARow = 0;
          if (status.status !== "pending") {
            final = status;
            break;
          }
        } catch (error) {
          errorsInARow += 1;
          lastProblem = describeError(error).summary;
          if (errorsInARow >= MAX_POLL_ERRORS_IN_A_ROW) break;
        }
      }

      const seconds = Math.round((Date.now() - startedAt) / 1000);
      const refreshed = await session.refetch();
      const after = refreshed.data?.credits?.remaining ?? null;
      const credits = `credits before: ${before === null ? "none (free plan)" : before}\ncredits after: ${after === null ? "none (free plan)" : after}`;

      if (final === null) {
        add(
          "GET /api/generate/:id/status",
          false,
          errorsInARow >= MAX_POLL_ERRORS_IN_A_ROW
            ? `gave up after ${errorsInARow} failed polls (${lastProblem})`
            : `still pending after ${seconds} s`,
          `generation id: ${generationId}\npolls: ${polls}\n${credits}`,
        );
        return;
      }

      if (final.status === "completed") {
        add(
          "GET /api/generate/:id/status",
          true,
          `completed after ${seconds} s, ${polls} polls`,
          `usable: ${String(final.usable)}\nmodel: ${final.model ?? "?"}\nblueprint size: ${JSON.stringify(final.blueprint).length} characters\n${credits}\nexpected: one credit spent`,
        );
        return;
      }

      // Failed. This is the expected result while the AI account has no funds. The run passes only
      // if the credit came back.
      const refunded = before === null || after === before;
      add(
        "GET /api/generate/:id/status",
        refunded,
        refunded
          ? `failed after ${seconds} s and the credit was ${before === null ? "not needed (free plan)" : "refunded"}`
          : `failed after ${seconds} s but the credit was NOT refunded`,
        `message: ${final.message ?? "none"}\npolls: ${polls}\n${credits}`,
      );
    } finally {
      clearInterval(timer);
      setAsyncRunning(false);
    }
  }

  const user = session.data ?? null;
  const selected = templates.find((template) => template.id === templateId);
  const canGenerate = user !== null && templateId !== "" && selected?.locked !== true && !generating && !asyncRunning;
  const canGenerateAsync =
    user !== null && templateId !== "" && selected?.locked !== true && !generating && !asyncRunning;

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pb-16">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold">Diagnostics (temporary)</h1>
        <p className="text-sm text-muted-foreground">
          Test harness for Phases 2 and 4. Not a product screen. Delete web/app/diagnostics before cutover.
        </p>
        <p className="text-sm break-all">
          Origin: <code>{origin === "" ? "..." : origin}</code>
        </p>
        {untrustedHost ? (
          <p className="text-sm text-destructive">
            This is the bare project alias. The backend does not trust it for sign-in checks. Open the
            branch address (synkrave-web-git-next-migration-...) instead.
          </p>
        ) : null}
      </header>

      <section className={SECTION}>
        <h2 className="font-medium">Tests 1 and 2: rewrite and database</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void probe("GET /api/health", "/api/health")}>
            Health
          </Button>
          <Button variant="outline" onClick={() => void probe("GET /api/health/ready", "/api/health/ready")}>
            Health ready (database)
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Pass: HTTP 200 and a JSON content type. If you see text/html, the request hit Next.js and the rewrite
          did not run.
        </p>
      </section>

      <section className={SECTION}>
        <h2 className="font-medium">Test 3: sign-in and cookie</h2>
        <p className="text-sm">
          {session.isPending
            ? "Checking session..."
            : session.isError
              ? `Could not check the session (${describeError(session.error).summary}). This is NOT signed out.`
              : user === null
                ? "Signed out"
                : `Signed in: ${user.email} | tier ${user.tier} | credits ${user.credits === null ? "none (free plan)" : `${user.credits.remaining}/${user.credits.allotment} (${user.credits.level})`}`}
        </p>
        <input
          className={INPUT}
          type="email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <input
          className={INPUT}
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <input
          className={INPUT}
          type="text"
          placeholder="Display name (register only, optional)"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={login.isPending || email === "" || password === ""}
            onClick={() =>
              void run(
                "POST /api/auth/login",
                () => login.mutateAsync({ email, password }),
                (result) => `signed in as ${result.user.email}\nexpires: ${result.expiresAt}`,
              )
            }
          >
            Log in
          </Button>
          <Button
            variant="secondary"
            disabled={register.isPending || email === "" || password === ""}
            onClick={() =>
              void run(
                "POST /api/auth/register",
                () =>
                  register.mutateAsync({
                    email,
                    password,
                    ...(displayName.trim() !== "" ? { displayName: displayName.trim() } : {}),
                  }),
                (result) => `registered ${result.user.email}\nexpires: ${result.expiresAt}`,
              )
            }
          >
            Register
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void run(
                "GET /api/auth/me (refetch)",
                async () => {
                  const result = await session.refetch({ throwOnError: true });
                  return result.data;
                },
                (data) => (data === null || data === undefined ? "401, signed out" : `me: ${data.email}`),
              )
            }
          >
            Check me
          </Button>
          <Button
            variant="outline"
            disabled={logout.isPending}
            onClick={() => void run("POST /api/auth/logout", () => logout.mutateAsync(), () => "signed out")}
          >
            Log out
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Pass: after login, reload this page. You should still be signed in (the HttpOnly cookie works). After
          logout and reload you should be signed out. The password is 8+ characters.
        </p>
      </section>

      <section className={SECTION}>
        <h2 className="font-medium">Test 4: proxy hops</h2>
        <p className="text-sm">
          After a successful login here, open Neon, table <code>sessions</code>, newest row, column{" "}
          <code>ip_address</code>. Compare with your real public IP (search &quot;what is my IP&quot; on your
          phone, on the same network). If it is a different address, set TRUST_PROXY_HOPS=2 on the backend.
        </p>
      </section>

      <section className={SECTION}>
        <h2 className="font-medium">Test 5: long generation</h2>
        <p className="text-xs text-muted-foreground">
          Uses one credit and one real AI call. Sign in first. The page waits as long as the server does.
        </p>
        <Button variant="outline" onClick={() => void loadTemplates()}>
          Load templates
        </Button>
        <select
          className={INPUT}
          value={templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          disabled={templates.length === 0}
        >
          {templates.length === 0 ? <option value="">No templates loaded</option> : null}
          {templates.map((template) => (
            <option key={template.id} value={template.id} disabled={template.locked}>
              {template.title} ({template.category}, {template.minTier}
              {template.locked ? ", locked" : ""}, {template.promptMode})
            </option>
          ))}
        </select>
        <textarea
          className={INPUT}
          rows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Prompt"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={schemaV2} onChange={(event) => setSchemaV2(event.target.checked)} />
          schemaVersion 2 (category blueprints)
        </label>
        <Button disabled={!canGenerate} onClick={() => void generate()}>
          {generating ? `Generating... ${elapsed} s` : "Generate"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Pass: it finishes with OK and a blueprint size. A 502/504 or a cut connection near 30 s, 60 s or 300 s
          means the rewrite or the platform is cutting long requests.
        </p>
      </section>

      <section className={SECTION}>
        <h2 className="font-medium">Test 6: async generation (Inngest)</h2>
        <p className="text-xs text-muted-foreground">
          Uses the template, prompt and schema choice from Test 5 (load templates there first). Sign in first. It
          queues the job, then checks its status every 2 seconds. Credits are read before and after.
        </p>
        <Button disabled={!canGenerateAsync} onClick={() => void generateAsync()}>
          {asyncRunning ? `Running... ${asyncElapsed} s` : "Start test run"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Pass with no AI funds: start is fast, the run ends as failed with a message, and the credits after equal
          the credits before. Pass with funds: it ends as completed and the credits drop by one. A run still
          pending after 6 minutes is a FAIL.
        </p>
      </section>

      <section className={SECTION}>
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Results</h2>
          <Button variant="ghost" size="sm" onClick={() => setLog([])}>
            Clear
          </Button>
        </div>
        {log.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : null}
        {log.map((entry) => (
          <div key={entry.id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="font-medium">
              <span className={entry.ok ? "text-green-600" : "text-destructive"}>{entry.ok ? "PASS" : "FAIL"}</span>{" "}
              {entry.label} <span className="text-xs text-muted-foreground">{entry.at}</span>
            </p>
            <p>{entry.summary}</p>
            <pre className="overflow-x-auto text-xs whitespace-pre-wrap break-all">{entry.detail}</pre>
          </div>
        ))}
      </section>
    </main>
  );
}
