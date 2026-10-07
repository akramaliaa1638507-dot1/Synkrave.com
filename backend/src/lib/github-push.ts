import type { ExportFile } from "./export-bundle";
import { HttpError } from "./http";

/**
 * Pushes an export to a GitHub repository as one commit, with the person's own token.
 *
 *   pushToGitHub({ token, repo, visibility, description?, files }) -> PushResult
 *
 * What it does:
 *   1. Checks the token (GET /user) and takes the owner name from GitHub.
 *   2. Repository missing  -> creates it (private unless asked otherwise) with an initial commit.
 *      Repository exists   -> only used if it holds synkrave.json at the root, meaning an earlier
 *                             Synkrave export. Any other repository is refused (409), so an
 *                             export can never mix files into somebody's unrelated project.
 *   3. Builds ONE new tree and ONE commit on the default branch. Files are added or replaced.
 *      Files that are not part of the export are left alone, and nothing is ever force-pushed.
 *   4. Same content as the last export -> no commit is made (`unchanged: true`).
 *
 * Only the Git Data API is used, so every file lands in a single commit. Messages in the errors
 * below are fixed text. Nothing GitHub sends back, and never the token, is passed on.
 *
 *   409 git_token_rejected      GitHub refused the saved token (revoked or expired)
 *   409 repository_in_use       the repository exists and is not a Synkrave export
 *   422 git_permission_denied   the token cannot create or write to repositories
 *   429 git_provider_rate_limited
 *   502 git_provider_unreachable
 */

const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 20_000;
const MARKER_FILE = "synkrave.json";
const REF_RETRIES = 4;
const REF_RETRY_DELAY_MS = 700;
const MAX_DESCRIPTION_CHARS = 350;

export interface PushOptions {
  token: string;
  /** Repository name under the token owner's account. Letters, digits, ".", "-" and "_". */
  repo: string;
  visibility: "private" | "public";
  description?: string;
  files: ExportFile[];
}

export interface PushResult {
  owner: string;
  repo: string;
  branch: string;
  repoUrl: string;
  /** The new commit, or null when nothing changed. */
  commitSha: string | null;
  created: boolean;
  unchanged: boolean;
}

interface ApiResult {
  status: number;
  data: unknown;
  rateLimited: boolean;
}

/* -------------------------------------------------------------------------- */
/* HTTP plumbing                                                              */
/* -------------------------------------------------------------------------- */

function unreachable(): HttpError {
  return new HttpError(502, "git_provider_unreachable", "Couldn't reach GitHub. Try again in a moment.");
}

async function api(token: string, method: string, path: string, body?: unknown): Promise<ApiResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Synkrave",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw unreachable();
  }

  const data: unknown = await response.json().catch(() => null);
  const rateLimited =
    response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
  return { status: response.status, data, rateLimited };
}

/** Returns the JSON body when the status is one of `ok`, otherwise throws a safe HttpError. */
function expectStatus(result: ApiResult, ok: number[]): Record<string, unknown> {
  if (ok.includes(result.status)) {
    if (typeof result.data === "object" && result.data !== null && !Array.isArray(result.data)) {
      return result.data as Record<string, unknown>;
    }
    throw unreachable();
  }
  if (result.rateLimited) {
    throw new HttpError(429, "git_provider_rate_limited", "GitHub is limiting requests right now. Try again in a few minutes.");
  }
  if (result.status === 401) {
    throw new HttpError(
      409,
      "git_token_rejected",
      "GitHub no longer accepts your saved token. Disconnect GitHub and connect it again.",
    );
  }
  if (result.status === 403) {
    throw permissionDenied();
  }
  throw unreachable();
}

function permissionDenied(): HttpError {
  return new HttpError(
    422,
    "git_permission_denied",
    'GitHub didn\'t allow this. Check that your token has the "repo" permission.',
  );
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function obj(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* -------------------------------------------------------------------------- */
/* Steps                                                                      */
/* -------------------------------------------------------------------------- */

interface RepoInfo {
  branch: string;
  repoUrl: string;
  created: boolean;
}

async function createRepository(token: string, options: PushOptions): Promise<RepoInfo> {
  const result = await api(token, "POST", "/user/repos", {
    name: options.repo,
    description: (options.description ?? "").slice(0, MAX_DESCRIPTION_CHARS),
    private: options.visibility === "private",
    // The initial commit gives the Git Data API a branch to build on. An empty repository has none.
    auto_init: true,
  });
  if (result.status === 422) {
    throw new HttpError(409, "repository_in_use", "A repository with this name can't be created. Pick another name.");
  }
  const data = expectStatus(result, [201]);
  return { branch: str(data["default_branch"]) || "main", repoUrl: str(data["html_url"]), created: true };
}

async function openExistingRepository(token: string, owner: string, repo: string, data: Record<string, unknown>): Promise<RepoInfo> {
  if (obj(data["permissions"])["push"] === false) {
    throw permissionDenied();
  }
  const marker = await api(token, "GET", `/repos/${owner}/${repo}/contents/${MARKER_FILE}`);
  if (marker.status === 404) {
    throw new HttpError(
      409,
      "repository_in_use",
      "A repository with this name already exists and wasn't created by a Synkrave export. Pick another name.",
    );
  }
  expectStatus(marker, [200]);
  return { branch: str(data["default_branch"]) || "main", repoUrl: str(data["html_url"]), created: false };
}

async function findOrCreateRepository(token: string, owner: string, options: PushOptions): Promise<RepoInfo> {
  const existing = await api(token, "GET", `/repos/${owner}/${options.repo}`);
  if (existing.status === 404) {
    return createRepository(token, options);
  }
  return openExistingRepository(token, owner, options.repo, expectStatus(existing, [200]));
}

/** A freshly created repository can take a moment before its first branch is readable. */
async function readHeadCommit(token: string, owner: string, repo: string, branch: string): Promise<string> {
  for (let attempt = 1; attempt <= REF_RETRIES; attempt++) {
    const ref = await api(token, "GET", `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    if (ref.status === 200) {
      const sha = str(obj(expectStatus(ref, [200])["object"])["sha"]);
      if (sha !== "") return sha;
      throw unreachable();
    }
    if ((ref.status === 404 || ref.status === 409) && attempt < REF_RETRIES) {
      await sleep(REF_RETRY_DELAY_MS);
      continue;
    }
    expectStatus(ref, [200]);
  }
  throw unreachable();
}

export async function pushToGitHub(options: PushOptions): Promise<PushResult> {
  const { token, files } = options;

  const user = expectStatus(await api(token, "GET", "/user"), [200]);
  const owner = str(user["login"]);
  if (owner === "") {
    throw unreachable();
  }

  const info = await findOrCreateRepository(token, owner, options);
  const repo = options.repo;
  const headSha = await readHeadCommit(token, owner, repo, info.branch);

  const headCommit = expectStatus(await api(token, "GET", `/repos/${owner}/${repo}/git/commits/${headSha}`), [200]);
  const baseTree = str(obj(headCommit["tree"])["sha"]);
  if (baseTree === "") {
    throw unreachable();
  }

  const tree = expectStatus(
    await api(token, "POST", `/repos/${owner}/${repo}/git/trees`, {
      base_tree: baseTree,
      tree: files.map((file) => ({ path: file.path, mode: "100644", type: "blob", content: file.content })),
    }),
    [201],
  );
  const treeSha = str(tree["sha"]);
  if (treeSha === "") {
    throw unreachable();
  }

  const result = { owner, repo, branch: info.branch, repoUrl: info.repoUrl, created: info.created };

  // Git trees are content-addressed: the same files give the same tree, so nothing changed.
  if (treeSha === baseTree) {
    return { ...result, commitSha: null, unchanged: true };
  }

  const commit = expectStatus(
    await api(token, "POST", `/repos/${owner}/${repo}/git/commits`, {
      message: info.created ? "Add Synkrave export" : "Update from Synkrave",
      tree: treeSha,
      parents: [headSha],
    }),
    [201],
  );
  const commitSha = str(commit["sha"]);
  if (commitSha === "") {
    throw unreachable();
  }

  // Never forced: if someone pushed in the meantime, GitHub refuses and nothing is overwritten.
  const moved = await api(token, "PATCH", `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(info.branch)}`, {
    sha: commitSha,
    force: false,
  });
  if (moved.status === 422) {
    throw new HttpError(409, "repository_changed", "The repository changed while exporting. Try again.");
  }
  expectStatus(moved, [200]);

  return { ...result, commitSha, unchanged: false };
}
