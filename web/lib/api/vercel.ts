import { apiFetch } from "@/lib/api/client";

/**
 * The Vercel connection and the website preview deploy, written by hand from
 * backend/src/routes/vercel-connections.ts (GET, PUT, DELETE /api/vercel/connection) and
 * backend/src/routes/projectDeployVercel.ts (POST /api/projects/:id/deploy/vercel and
 * GET /api/projects/:id/deploy/vercel/:deploymentId). Keep in step with them.
 *
 * Only website projects can be deployed, and the server enforces it (422 preview_not_supported).
 * The token is only ever sent. The server never returns it.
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
  /** Full https address of the preview, or "" if Vercel has not sent one yet. */
  url: string;
  state: VercelDeployState;
  ready: boolean;
}

export const VERCEL_TOKEN_URL = "https://vercel.com/account/tokens";

const TEAM_ID_PATTERN = /^team_[A-Za-z0-9]+$/;
const OPENABLE_URL_PATTERN = /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

/** Same rule as the server. An empty value means "personal account" and is valid. */
export function isValidTeamId(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "" || TEAM_ID_PATTERN.test(trimmed);
}

/** A preview link is only shown as a link when it is a plain https address. */
export function isOpenableDeploymentUrl(url: string): boolean {
  return OPENABLE_URL_PATTERN.test(url);
}

export async function fetchVercelConnection(signal?: AbortSignal): Promise<VercelConnection | null> {
  const data = await apiFetch<{ success: true; connection: VercelConnection | null }>("/api/vercel/connection", { signal });
  return data.connection ?? null;
}

/** Checks the token with Vercel, saves it encrypted, returns the connection. */
export async function connectVercel(input: { token: string; teamId?: string }): Promise<VercelConnection> {
  const teamId = input.teamId?.trim() ?? "";
  const body = teamId === "" ? { token: input.token.trim() } : { token: input.token.trim(), teamId };
  const data = await apiFetch<{ success: true; connection: VercelConnection }>("/api/vercel/connection", { method: "PUT", body });
  return data.connection;
}

export async function disconnectVercel(): Promise<void> {
  await apiFetch<{ success: true }>("/api/vercel/connection", { method: "DELETE" });
}

/** Creates the preview deployment. It may still be building when this returns. */
export async function deployToVercel(projectId: string): Promise<VercelDeployment> {
  const data = await apiFetch<{ success: true; result: VercelDeployment & { projectName: string } }>(
    `/api/projects/${encodeURIComponent(projectId)}/deploy/vercel`,
    { method: "POST", body: {} },
  );
  const { deploymentId, url, state, ready } = data.result;
  return { deploymentId, url, state, ready };
}

export async function fetchVercelDeployment(projectId: string, deploymentId: string): Promise<VercelDeployment> {
  const data = await apiFetch<{ success: true; result: VercelDeployment }>(
    `/api/projects/${encodeURIComponent(projectId)}/deploy/vercel/${encodeURIComponent(deploymentId)}`,
  );
  const { url, state, ready } = data.result;
  return { deploymentId: data.result.deploymentId, url, state, ready };
}
