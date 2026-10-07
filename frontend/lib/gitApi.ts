import { ApiError } from "./api";
import { authedJson } from "./authedFetch";
import { slugify } from "./blueprintExport";

/**
 * GitHub and Bitbucket connection and export calls (backend routes/gitConnections.ts,
 * routes/projectExportGithub.ts and routes/projectExportBitbucket.ts).
 *
 *   listGitConnections()                         -> the person's saved connections
 *   connectGit(provider, { token, email? })      -> checks the token, saves it, returns the connection
 *   disconnectGit(provider)                      -> removes the saved token
 *   exportToGit(provider, projectId, options)    -> pushes the project, returns where it went
 *
 * GIT_PROVIDER_INFO holds everything that differs between the two services (labels, where to
 * create a token, whether an email or workspace is needed), so the screens stay the same.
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

export interface GitExportOptions {
  /** Repository name. Left out, the server uses the project's name as a slug. */
  repo?: string;
  visibility?: "private" | "public";
  /** Bitbucket only. Left out, the server uses the first workspace the account owns. */
  workspace?: string;
}

export interface GitExportResult {
  /** The GitHub account, or the Bitbucket workspace. */
  owner: string;
  repo: string;
  branch: string;
  repoUrl: string;
  /** The new commit, or null when nothing had changed (or the commit address was not given). */
  commitSha: string | null;
  created: boolean;
  unchanged: boolean;
}

export interface GitProviderInfo {
  label: string;
  /** Where the person creates the access token. */
  tokenUrl: string;
  tokenLabel: string;
  /** One or two sentences on what the token needs. */
  tokenHelp: string;
  needsEmail: boolean;
  supportsWorkspace: boolean;
  /** A repository link is only opened when it starts with this. */
  repoUrlPrefix: string;
}

export const GIT_PROVIDER_INFO: Record<GitProvider, GitProviderInfo> = {
  github: {
    label: "GitHub",
    tokenUrl: "https://github.com/settings/tokens/new?scopes=repo&description=Synkrave",
    tokenLabel: "Create a token on GitHub",
    tokenHelp: "Create a classic token with the repo permission, then paste it here.",
    needsEmail: false,
    supportsWorkspace: false,
    repoUrlPrefix: "https://github.com/",
  },
  bitbucket: {
    label: "Bitbucket",
    tokenUrl: "https://id.atlassian.com/manage-profile/security/api-tokens",
    tokenLabel: "Create a token on Atlassian",
    tokenHelp:
      "Create an API token that can read your account and workspaces and read and write repositories. Enter it with the email address of your Atlassian account.",
    needsEmail: true,
    supportsWorkspace: true,
    repoUrlPrefix: "https://bitbucket.org/",
  },
};

const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const BITBUCKET_REPO_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** Same rules as the server, so a bad name is caught before any request is made. */
export function isValidRepoName(provider: GitProvider, name: string): boolean {
  const trimmed = name.trim();
  if (provider === "bitbucket") {
    return BITBUCKET_REPO_PATTERN.test(trimmed);
  }
  return GITHUB_REPO_PATTERN.test(trimmed) && trimmed !== "." && trimmed !== ".." && !trimmed.toLowerCase().endsWith(".git");
}

/** A starting suggestion for the repository name field (lowercase, so valid on both services). */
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

function parseExportResult(value: unknown): GitExportResult | null {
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
  const email = input.email?.trim() ?? "";
  const body = provider === "bitbucket" && email !== "" ? { token: input.token, email } : { token: input.token };
  const data = await authedJson("PUT", `/api/git/connections/${provider}`, body);
  const connection = isRecord(data) ? parseConnection(data["connection"]) : null;
  if (connection === null) throw invalidResponse();
  return connection;
}

export async function disconnectGit(provider: GitProvider): Promise<void> {
  await authedJson("DELETE", `/api/git/connections/${provider}`);
}

export async function exportToGit(provider: GitProvider, projectId: string, options: GitExportOptions): Promise<GitExportResult> {
  const body: GitExportOptions = {};
  if (options.repo !== undefined && options.repo.trim() !== "") body.repo = options.repo.trim();
  if (options.visibility !== undefined) body.visibility = options.visibility;
  if (provider === "bitbucket" && options.workspace !== undefined && options.workspace.trim() !== "") {
    body.workspace = options.workspace.trim();
  }

  const data = await authedJson("POST", `/api/projects/${encodeURIComponent(projectId)}/export/${provider}`, body);
  const result = isRecord(data) ? parseExportResult(data["result"]) : null;
  if (result === null) throw invalidResponse();
  return result;
      }
