import { apiFetch } from "@/lib/api/client";
import { slugify } from "@/lib/blueprint-view";

/**
 * The GitHub and Bitbucket connections and the push of a project, written by hand from
 * backend/src/routes/gitConnections.ts (GET /api/git/connections, PUT and DELETE
 * /api/git/connections/:provider), backend/src/routes/projectExportGithub.ts and
 * backend/src/routes/projectExportBitbucket.ts (POST /api/projects/:id/export/github and /bitbucket).
 * Keep in step with them.
 *
 * GIT_PROVIDER_INFO holds everything that differs between the two services, so the sheet is the
 * same for both. The token is only ever sent. The server never returns it.
 */
export type GitProvider = "github" | "bitbucket";

export const GIT_PROVIDERS: readonly GitProvider[] = ["github", "bitbucket"];

export interface GitConnection {
  id: string;
  provider: GitProvider;
  accountLogin: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export type GitVisibility = "private" | "public";

export interface GitPushOptions {
  /** Repository name. Left out, the server uses the project's name as a slug. */
  repo?: string;
  visibility?: GitVisibility;
  /** Bitbucket only. Left out, the server uses the first workspace the account owns. */
  workspace?: string;
}

export interface GitPushResult {
  /** The GitHub account, or the Bitbucket workspace. */
  owner: string;
  repo: string;
  branch: string;
  repoUrl: string;
  /** The new commit, or null when nothing had changed. */
  commitSha: string | null;
  created: boolean;
  unchanged: boolean;
}

export interface GitProviderInfo {
  label: string;
  /** Where the person creates the access token. */
  tokenUrl: string;
  tokenLabel: string;
  tokenHelp: string;
  needsEmail: boolean;
  supportsWorkspace: boolean;
  /** A repository link is only shown as a link when it starts with this. */
  repoUrlPrefix: string;
  repoNameHint: string;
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
    repoNameHint: "Use letters, digits, dots, dashes and underscores only. The name can't end in .git.",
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
    repoNameHint: "Use lowercase letters, digits, dots, dashes and underscores only.",
  },
};

const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const BITBUCKET_REPO_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** Same rules as the server, so a bad name is caught before any request is made. */
export function isValidRepoName(provider: GitProvider, name: string): boolean {
  const trimmed = name.trim();
  if (provider === "bitbucket") return BITBUCKET_REPO_PATTERN.test(trimmed);
  return GITHUB_REPO_PATTERN.test(trimmed) && trimmed !== "." && trimmed !== ".." && !trimmed.toLowerCase().endsWith(".git");
}

/** A starting suggestion for the repository name (lowercase, so valid on both services). */
export function suggestedRepoName(projectName: string): string {
  return slugify(projectName);
}

export async function fetchGitConnections(signal?: AbortSignal): Promise<GitConnection[]> {
  const data = await apiFetch<{ success: true; connections: GitConnection[] }>("/api/git/connections", { signal });
  return data.connections;
}

/** Checks the token with the provider, saves it encrypted, returns the connection. Bitbucket also needs the email. */
export async function connectGit(provider: GitProvider, input: { token: string; email?: string }): Promise<GitConnection> {
  const email = input.email?.trim() ?? "";
  const token = input.token.trim();
  const body = provider === "bitbucket" && email !== "" ? { token, email } : { token };
  const data = await apiFetch<{ success: true; connection: GitConnection }>(`/api/git/connections/${provider}`, { method: "PUT", body });
  return data.connection;
}

export async function disconnectGit(provider: GitProvider): Promise<void> {
  await apiFetch<{ success: true }>(`/api/git/connections/${provider}`, { method: "DELETE" });
}

/** The first push creates the repository. Later pushes add a commit, or report that nothing changed. */
export async function pushToGit(provider: GitProvider, projectId: string, options: GitPushOptions): Promise<GitPushResult> {
  const body: GitPushOptions = {};
  if (options.repo !== undefined && options.repo.trim() !== "") body.repo = options.repo.trim();
  if (options.visibility !== undefined) body.visibility = options.visibility;
  if (provider === "bitbucket" && options.workspace !== undefined && options.workspace.trim() !== "") {
    body.workspace = options.workspace.trim();
  }
  const data = await apiFetch<{ success: true; result: GitPushResult }>(
    `/api/projects/${encodeURIComponent(projectId)}/export/${provider}`,
    { method: "POST", body },
  );
  return data.result;
}
