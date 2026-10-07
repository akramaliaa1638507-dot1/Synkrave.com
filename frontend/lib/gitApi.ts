import { ApiError } from "./api";
import { authedJson } from "./authedFetch";
import { slugify } from "./blueprintExport";

/**
 * GitHub connection and export calls (backend routes/gitConnections.ts and
 * routes/projectExportGithub.ts).
 *
 *   listGitConnections()                 -> the person's saved connections
 *   connectGit("github", { token })      -> checks the token, saves it, returns the connection
 *   disconnectGit("github")              -> removes the saved token
 *   exportToGitHub(projectId, options)   -> pushes the project, returns where it went
 *
 * The token is only ever sent, never stored on the phone or returned by the server.
 */

export type GitProvider = "github" | "bitbucket";

export interface GitConnection {
  id: string;
  provider: GitProvider;
  accountLogin: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface GitHubExportOptions {
  /** Repository name. Left out, the server uses the project's name as a slug. */
  repo?: string;
  visibility?: "private" | "public";
}

export interface GitHubExportResult {
  owner: string;
  repo: string;
  branch: string;
  repoUrl: string;
  /** The new commit, or null when nothing had changed. */
  commitSha: string | null;
  created: boolean;
  unchanged: boolean;
}

const REPO_NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

/** Same rule as the server, so a bad name is caught before any request is made. */
export function isValidRepoName(name: string): boolean {
  const trimmed = name.trim();
  return REPO_NAME_PATTERN.test(trimmed) && trimmed !== "." && trimmed !== ".." && !trimmed.toLowerCase().endsWith(".git");
}

/** A starting suggestion for the repository name field. */
export function suggestedRepoName(projectName: string): string {
  return slugify(projectName);
}

function invalidResponse(): ApiError {
  return new ApiError(0, "invalid_response", "The server sent an unexpected answer.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConnection(value: unknown): GitConnection | null {
  if (!isRecord(value)) return null;
  const { id, provider, accountLogin, createdAt, lastUsedAt } = value;
  if (typeof id !== "string" || typeof accountLogin !== "string" || typeof createdAt !== "string") return null;
  if (provider !== "github" && provider !== "bitbucket") return null;
  return { id, provider, accountLogin, createdAt, lastUsedAt: typeof lastUsedAt === "string" ? lastUsedAt : null };
}

function parseExportResult(value: unknown): GitHubExportResult | null {
  if (!isRecord(value)) return null;
  const { owner, repo, branch, repoUrl, commitSha, created, unchanged } = value;
  if (typeof owner !== "string" || typeof repo !== "string" || typeof branch !== "string") return null;
  if (typeof repoUrl !== "string" || typeof created !== "boolean" || typeof unchanged !== "boolean") return null;
  return { owner, repo, branch, repoUrl, commitSha: typeof commitSha === "string" ? commitSha : null, created, unchanged };
}

export async function listGitConnections(): Promise<GitConnection[]> {
  const data = await authedJson("GET", "/api/git/connections");
  if (!isRecord(data) || !Array.isArray(data["connections"])) throw invalidResponse();
  return data["connections"].map(parseConnection).filter((item): item is GitConnection => item !== null);
}

export async function connectGit(provider: GitProvider, input: { token: string; email?: string }): Promise<GitConnection> {
  const body = input.email === undefined ? { token: input.token } : { token: input.token, email: input.email };
  const data = await authedJson("PUT", `/api/git/connections/${provider}`, body);
  const connection = isRecord(data) ? parseConnection(data["connection"]) : null;
  if (connection === null) throw invalidResponse();
  return connection;
}

export async function disconnectGit(provider: GitProvider): Promise<void> {
  await authedJson("DELETE", `/api/git/connections/${provider}`);
}

export async function exportToGitHub(projectId: string, options: GitHubExportOptions): Promise<GitHubExportResult> {
  const body: GitHubExportOptions = {};
  if (options.repo !== undefined && options.repo.trim() !== "") body.repo = options.repo.trim();
  if (options.visibility !== undefined) body.visibility = options.visibility;

  const data = await authedJson("POST", `/api/projects/${encodeURIComponent(projectId)}/export/github`, body);
  const result = isRecord(data) ? parseExportResult(data["result"]) : null;
  if (result === null) throw invalidResponse();
  return result;
}
