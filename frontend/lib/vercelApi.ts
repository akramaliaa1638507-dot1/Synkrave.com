import { ApiError, isApiError, type BlueprintView } from "./api";
import { authedJson } from "./authedFetch";
import { isKindBlueprint } from "./blueprintSummary";

/**
 * Vercel connection and preview deploy calls (backend routes/vercel-connections.ts and
 * routes/projectDeployVercel.ts).
 *
 *   getVercelConnection()                  -> the saved connection, or null
 *   connectVercel({ token, teamId? })      -> checks the token with Vercel, saves it, returns the connection
 *   disconnectVercel()                     -> removes the saved token
 *   deployToVercel(projectId)              -> creates the preview deployment (may still be building)
 *   getVercelDeployment(projectId, id)     -> the deployment's current state, for polling
 *
 * Only website projects can be deployed. canDeployToVercel() is the one check the screens use to
 * show or hide the Deploy button; the server enforces the same rule.
 *
 * The token is only ever sent, never stored on the phone or returned by the server.
 */

export type VercelDeployState = "queued" | "building" | "ready" | "error" | "canceled";

export interface VercelConnection {
  id: string;
  accountLogin: string;
  /** "team_..." when previews go to a team, null for the personal account. */
  teamId: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface VercelDeployment {
  deploymentId: string;
  /** Full https address of the preview, or "" if Vercel didn't send one yet. */
  url: string;
  state: VercelDeployState;
  ready: boolean;
}

export interface VercelDeployResult extends VercelDeployment {
  /** The project's name on Vercel, e.g. "synkrave-acme-store-3f9c2a71". */
  projectName: string;
}

export const VERCEL_INFO = {
  label: "Vercel",
  tokenUrl: "https://vercel.com/account/tokens",
  tokenLabel: "Create a token on Vercel",
  tokenHelp:
    "Create an access token on Vercel and paste it here. Pick the account or team you want previews to be deployed to.",
} as const;

const TEAM_ID_PATTERN = /^team_[A-Za-z0-9]+$/;
const DEPLOYMENT_STATES: readonly string[] = ["queued", "building", "ready", "error", "canceled"];
const OPENABLE_URL_PATTERN = /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

/** Same rule as the server. An empty value means "personal account" and is valid. */
export function isValidTeamId(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "" || TEAM_ID_PATTERN.test(trimmed);
}

/** True only for a website project. Automation, agent and legacy projects get no Deploy button. */
export function canDeployToVercel(blueprint: BlueprintView | null | undefined): boolean {
  if (blueprint === null || blueprint === undefined) return false;
  return isKindBlueprint(blueprint) && blueprint.kind === "website";
}

/** A preview link is only opened when it is a plain https address. */
export function isOpenableDeploymentUrl(url: string): boolean {
  return OPENABLE_URL_PATTERN.test(url);
}

/** Network blips and Vercel being briefly unreachable are worth retrying while polling. Nothing else is. */
export function isTransientError(error: unknown): boolean {
  return isApiError(error) && (error.code === "network_error" || error.status >= 500);
}

function invalidResponse(): ApiError {
  return new ApiError(0, "invalid_response", "The server sent an unexpected answer.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConnection(value: unknown): VercelConnection | null {
  if (!isRecord(value)) return null;
  const { id, accountLogin, teamId, createdAt, lastUsedAt } = value;
  if (typeof id !== "string" || typeof accountLogin !== "string" || typeof createdAt !== "string") return null;
  return {
    id,
    accountLogin,
    teamId: typeof teamId === "string" && teamId !== "" ? teamId : null,
    createdAt,
    lastUsedAt: typeof lastUsedAt === "string" ? lastUsedAt : null,
  };
}

function parseDeployment(value: unknown): VercelDeployment | null {
  if (!isRecord(value)) return null;
  const { deploymentId, url, state, ready } = value;
  if (typeof deploymentId !== "string" || deploymentId === "") return null;
  if (typeof state !== "string" || !DEPLOYMENT_STATES.includes(state)) return null;
  return {
    deploymentId,
    url: typeof url === "string" ? url : "",
    state: state as VercelDeployState,
    ready: ready === true,
  };
}

export async function getVercelConnection(): Promise<VercelConnection | null> {
  const data = await authedJson("GET", "/api/vercel/connection");
  if (!isRecord(data) || !("connection" in data)) throw invalidResponse();
  if (data["connection"] === null) return null;
  const connection = parseConnection(data["connection"]);
  if (connection === null) throw invalidResponse();
  return connection;
}

export async function connectVercel(input: { token: string; teamId?: string }): Promise<VercelConnection> {
  const teamId = input.teamId?.trim() ?? "";
  const body = teamId === "" ? { token: input.token } : { token: input.token, teamId };
  const data = await authedJson("PUT", "/api/vercel/connection", body);
  const connection = isRecord(data) ? parseConnection(data["connection"]) : null;
  if (connection === null) throw invalidResponse();
  return connection;
}

export async function disconnectVercel(): Promise<void> {
  await authedJson("DELETE", "/api/vercel/connection");
}

export async function deployToVercel(projectId: string): Promise<VercelDeployResult> {
  const data = await authedJson("POST", `/api/projects/${encodeURIComponent(projectId)}/deploy/vercel`, {});
  const result = isRecord(data) ? data["result"] : null;
  const deployment = parseDeployment(result);
  const projectName = isRecord(result) && typeof result["projectName"] === "string" ? result["projectName"] : "";
  if (deployment === null) throw invalidResponse();
  return { ...deployment, projectName };
}

export async function getVercelDeployment(projectId: string, deploymentId: string): Promise<VercelDeployment> {
  const path = `/api/projects/${encodeURIComponent(projectId)}/deploy/vercel/${encodeURIComponent(deploymentId)}`;
  const data = await authedJson("GET", path);
  const deployment = isRecord(data) ? parseDeployment(data["result"]) : null;
  if (deployment === null) throw invalidResponse();
  return deployment;
    }
