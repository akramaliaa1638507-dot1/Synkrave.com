import type { ExportFile } from "./export-bundle";
import { HttpError } from "./http";

/**
 * Vercel REST client and preview deployment engine.
 *
 *   verifyVercelToken(auth)                       -> { login }
 *   deployPreviewToVercel({ auth, projectName, files, target?, waitMs? })
 *                                                 -> { deploymentId, url, state, ready, projectName }
 *   getVercelDeployment(auth, deploymentId)       -> { deploymentId, url, state, ready }
 *   vercelProjectName(slug, hint)                 -> a safe, recognisable Vercel project name
 *
 * It takes the files from preview-site.ts (buildPreviewSite) and creates ONE deployment with
 * the person's own Vercel token, using POST /v13/deployments with the files inlined in the
 * request body. A preview is a handful of small text files, so there is no separate file
 * upload step. No framework is selected, so Vercel serves the folder as a static site.
 *
 * Two deliberate choices:
 *   - The backend itself runs as a serverless function, so one request can't wait for a long
 *     build. deployPreviewToVercel waits only a few seconds for a fast static deploy and
 *     otherwise returns the current state. Poll getVercelDeployment for the rest.
 *   - Deploying with a project `name` that already exists adds a deployment to THAT project.
 *     vercelProjectName() adds a "synkrave-" prefix and a per-project suffix, so a preview can't
 *     land inside one of the person's unrelated Vercel projects by name collision.
 *
 * Nothing Vercel sends back, and never the token, is passed on in an error. Every error below
 * has fixed text that is safe to show:
 *   409 vercel_token_rejected      Vercel no longer accepts the token (revoked or expired)
 *   422 vercel_permission_denied   the token can't deploy (wrong scope or team)
 *   422 vercel_team_not_accessible the token can't see the team id it was saved with
 *   422 invalid_vercel_token       Vercel refused the token when it was first connected
 *   422 vercel_plan_limit          the Vercel account hit a usage or billing limit
 *   422 vercel_deploy_rejected     Vercel refused the files or the project name
 *   422 vercel_deploy_failed       the deployment was created but failed or was canceled
 *   413 preview_too_large          the files are too big to send in one request
 *   429 vercel_rate_limited
 *   502 vercel_unreachable         network failure, timeout, or an unexpected answer
 */

const API = "https://api.vercel.com";
const USER_AGENT = "Synkrave";
const VERIFY_TIMEOUT_MS = 10_000;
const CREATE_TIMEOUT_MS = 25_000;
const STATUS_TIMEOUT_MS = 10_000;
const DEFAULT_WAIT_MS = 6_000;
const MAX_WAIT_MS = 15_000;
const POLL_INTERVAL_MS = 1_500;
const MAX_INLINE_BYTES = 4_000_000;
const MAX_LOGIN_CHARS = 100;
const MAX_PROJECT_NAME_CHARS = 100;

export interface VercelAuth {
  token: string;
  /** Deploy into this team instead of the personal account. Looks like "team_abc123". */
  teamId?: string;
}

export type VercelState = "queued" | "building" | "ready" | "error" | "canceled";

export interface VercelDeployment {
  deploymentId: string;
  /** Full https URL of this deployment, or "" if Vercel didn't send one. */
  url: string;
  state: VercelState;
  /** Shorthand for state === "ready". */
  ready: boolean;
}

export interface DeployResult extends VercelDeployment {
  projectName: string;
}

export interface DeployOptions {
  auth: VercelAuth;
  /** Use vercelProjectName(). Validated again here. */
  projectName: string;
  files: ExportFile[];
  /** "preview" (default) or "production". See the note in the route about deployment protection. */
  target?: "preview" | "production";
  /** How long to wait for the build before returning the current state. Capped at 15 seconds. */
  waitMs?: number;
  /** Framework preset for the project. Left out = no framework (a static site), as the preview always was. */
  framework?: "nextjs";
  /** Stored as deployment metadata. Default "synkrave-preview". */
  source?: string;
}

/* -------------------------------------------------------------------------- */
/* Names                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * "acme-store" + "3f9c2a71-..." -> "synkrave-acme-store-3f9c2a71".
 * Vercel project names are lowercase, at most 100 characters, and may not contain "---".
 * `hint` is anything stable and unique per Synkrave project, normally the project id.
 */
export function vercelProjectName(slug: string, hint: string): string {
  const suffix = (hint ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8);
  const base = (slug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const name = ["synkrave", base, suffix]
    .filter((part) => part !== "")
    .join("-")
    .replace(/-{2,}/g, "-")
    .slice(0, MAX_PROJECT_NAME_CHARS)
    .replace(/-+$/g, "");
  return name;
}

const VALID_PROJECT_NAME = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

function assertProjectName(name: string): void {
  if (name.length === 0 || name.length > MAX_PROJECT_NAME_CHARS || !VALID_PROJECT_NAME.test(name) || name.includes("---")) {
    throw new HttpError(422, "vercel_deploy_rejected", "Vercel can't use this project name.");
  }
}

/* -------------------------------------------------------------------------- */
/* HTTP plumbing                                                              */
/* -------------------------------------------------------------------------- */

interface VercelResult {
  status: number;
  data: unknown;
}

function unreachable(): HttpError {
  return new HttpError(502, "vercel_unreachable", "Couldn't reach Vercel. Try again in a moment.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function obj(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function withTeam(path: string, auth: VercelAuth, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams(extra);
  if (auth.teamId !== undefined && auth.teamId !== "") {
    params.set("teamId", auth.teamId);
  }
  const query = params.toString();
  return query === "" ? path : `${path}?${query}`;
}

async function vercelApi(
  auth: VercelAuth,
  method: "GET" | "POST",
  path: string,
  timeoutMs: number,
  body?: Record<string, unknown>,
): Promise<VercelResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${auth.token}`,
    Accept: "application/json",
    "User-Agent": USER_AGENT,
  };
  let payload: string | undefined;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API}${path}`, { method, headers, body: payload, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw unreachable();
  }

  const text = await response.text().catch(() => "");
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

/** Turns a failed call into a safe HttpError. Returns normally only when the status is in `ok`. */
function expectStatus(result: VercelResult, ok: number[], context: "verify" | "create" | "status"): Record<string, unknown> {
  if (ok.includes(result.status)) {
    const data = obj(result.data);
    if (Object.keys(data).length === 0) throw unreachable();
    return data;
  }
  switch (result.status) {
    case 401:
      throw new HttpError(
        409,
        "vercel_token_rejected",
        "Vercel no longer accepts your saved token. Disconnect Vercel and connect it again.",
      );
    case 402:
      throw new HttpError(422, "vercel_plan_limit", "Your Vercel account has reached a usage or billing limit.");
    case 403:
      throw new HttpError(
        422,
        "vercel_permission_denied",
        "Vercel didn't allow this. Check that your token can create deployments for this account or team.",
      );
    case 429:
      throw new HttpError(429, "vercel_rate_limited", "Vercel is limiting requests right now. Try again in a few minutes.");
    case 400:
    case 422:
      if (context === "create") {
        throw new HttpError(
          422,
          "vercel_deploy_rejected",
          "Vercel rejected the preview files. Try again, or contact support if it keeps happening.",
        );
      }
      throw unreachable();
    default:
      throw unreachable();
  }
}

/* -------------------------------------------------------------------------- */
/* Token check                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Confirms the token works and returns the account name to show in the app.
 * When `auth.teamId` is set, also confirms the token can see that team, because /v2/user
 * ignores the team and a wrong team id would otherwise only fail later, at deploy time.
 */
export async function verifyVercelToken(auth: VercelAuth): Promise<{ login: string }> {
  if (auth.token === undefined || auth.token.trim() === "") {
    throw new HttpError(400, "invalid_request", "A Vercel token is required.");
  }
  const result = await vercelApi(auth, "GET", "/v2/user", VERIFY_TIMEOUT_MS);
  if (result.status === 401 || result.status === 403) {
    throw new HttpError(422, "invalid_vercel_token", "Vercel didn't accept this token. Check it and try again.");
  }
  const data = expectStatus(result, [200], "verify");
  const user = obj(data["user"]);
  const login = (str(user["username"]) || str(user["name"]) || str(user["email"]).split("@")[0]).trim().slice(0, MAX_LOGIN_CHARS);
  if (login === "") throw unreachable();

  if (auth.teamId !== undefined && auth.teamId !== "") {
    if (!/^team_[A-Za-z0-9]+$/.test(auth.teamId)) {
      throw new HttpError(
        422,
        "vercel_team_not_accessible",
        "This token can't use that Vercel team. Check the team id and the token's scope.",
      );
    }
    const team = await vercelApi(auth, "GET", `/v2/teams/${auth.teamId}`, VERIFY_TIMEOUT_MS);
    if (team.status === 403 || team.status === 404) {
      throw new HttpError(
        422,
        "vercel_team_not_accessible",
        "This token can't use that Vercel team. Check the team id and the token's scope.",
      );
    }
    expectStatus(team, [200], "verify");
  }

  return { login };
}

/* -------------------------------------------------------------------------- */
/* Deployments                                                                */
/* -------------------------------------------------------------------------- */

function normalizeState(value: unknown): VercelState {
  switch (str(value).toUpperCase()) {
    case "READY":
      return "ready";
    case "ERROR":
      return "error";
    case "CANCELED":
      return "canceled";
    case "QUEUED":
    case "INITIALIZING":
      return "queued";
    default:
      return "building";
  }
}

const SAFE_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

function readDeployment(data: Record<string, unknown>): VercelDeployment {
  const deploymentId = str(data["id"]);
  if (deploymentId === "") throw unreachable();

  const host = str(data["url"]).trim();
  const url = host !== "" && SAFE_HOST.test(host) ? `https://${host}` : "";

  const state = normalizeState(data["readyState"] ?? data["status"]);
  return { deploymentId, url, state, ready: state === "ready" };
}

function failIfDead(deployment: VercelDeployment): void {
  if (deployment.state === "error" || deployment.state === "canceled") {
    throw new HttpError(422, "vercel_deploy_failed", "The preview deployment failed on Vercel. Try again.");
  }
}

/** Reads the current state of a deployment. Safe to poll every couple of seconds. */
export async function getVercelDeployment(auth: VercelAuth, deploymentId: string): Promise<VercelDeployment> {
  if (!/^dpl_[A-Za-z0-9]+$/.test(deploymentId)) {
    throw new HttpError(404, "deployment_not_found", "Deployment not found.");
  }
  const result = await vercelApi(auth, "GET", withTeam(`/v13/deployments/${deploymentId}`, auth), STATUS_TIMEOUT_MS);
  if (result.status === 404) {
    throw new HttpError(404, "deployment_not_found", "Deployment not found.");
  }
  const deployment = readDeployment(expectStatus(result, [200], "status"));
  failIfDead(deployment);
  return deployment;
}

const MAX_LOG_LINES = 30;
const MAX_LOG_CHARS = 3000;

/** The part of a build log that explains a failure: from the first error line, or else the last lines. */
export function errorLinesOf(events: unknown): string[] {
  if (!Array.isArray(events)) return [];
  const lines = events
    .map((event) => str(obj(obj(event)["payload"])["text"]) || str(obj(event)["text"]))
    .map((line) => line.replace(/\u001b\[[0-9;]*m/g, "").trimEnd())
    .filter((line) => line.trim() !== "");
  const first = lines.findIndex((line) => /error|failed/i.test(line));
  const chosen = first === -1 ? lines.slice(-MAX_LOG_LINES) : lines.slice(first, first + MAX_LOG_LINES);
  let left = MAX_LOG_CHARS;
  return chosen.map((line) => line.slice(0, Math.max(0, left))).filter((line) => ((left -= line.length), line !== ""));
}

/** The build log lines of one of the person's own deployments. */
export async function getDeploymentErrorLines(auth: VercelAuth, deploymentId: string): Promise<string[]> {
  if (!/^dpl_[A-Za-z0-9]+$/.test(deploymentId)) {
    throw new HttpError(404, "deployment_not_found", "Deployment not found.");
  }
  const path = withTeam(`/v3/deployments/${deploymentId}/events`, auth, { builds: "1", limit: "-1" });
  const result = await vercelApi(auth, "GET", path, STATUS_TIMEOUT_MS);
  if (result.status === 404) throw new HttpError(404, "deployment_not_found", "Deployment not found.");
  if (result.status !== 200) expectStatus(result, [200], "status");
  return errorLinesOf(result.data);
}

/**
 * Creates one preview deployment from the generated files.
 * Returns as soon as the build is ready, or after `waitMs` with the state at that moment.
 */
export async function deployPreviewToVercel(options: DeployOptions): Promise<DeployResult> {
  const { auth, projectName, files } = options;
  assertProjectName(projectName);

  if (files.length === 0) {
    throw new HttpError(422, "nothing_to_preview", "There are no files to deploy.");
  }
  let bytes = 0;
  for (const file of files) {
    bytes += Buffer.byteLength(file.content, "utf8");
  }
  if (bytes > MAX_INLINE_BYTES) {
    throw new HttpError(413, "preview_too_large", "This preview is too large to deploy.");
  }

  const body: Record<string, unknown> = {
    name: projectName,
    files: files.map((file) => ({ file: file.path, data: file.content, encoding: "utf-8" })),
    // framework null = no framework, so Vercel serves the folder as plain static files.
    // "nextjs" is used for generated Next.js projects (phase 18).
    projectSettings: { framework: options.framework ?? null },
    meta: { source: options.source ?? "synkrave-preview" },
  };
  if (options.target === "production") {
    body["target"] = "production";
  }

  const path = withTeam("/v13/deployments", auth, { skipAutoDetectionConfirmation: "1" });
  const created = await vercelApi(auth, "POST", path, CREATE_TIMEOUT_MS, body);
  let deployment = readDeployment(expectStatus(created, [200, 201], "create"));
  failIfDead(deployment);

  const waitMs = Math.min(Math.max(options.waitMs ?? DEFAULT_WAIT_MS, 0), MAX_WAIT_MS);
  const deadline = Date.now() + waitMs;
  while (!deployment.ready && Date.now() + POLL_INTERVAL_MS <= deadline) {
    await sleep(POLL_INTERVAL_MS);
    deployment = await getVercelDeployment(auth, deployment.deploymentId);
  }

  return { ...deployment, projectName };
}
