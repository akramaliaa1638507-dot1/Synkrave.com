import { api, expectStatus, obj, permissionDenied, sleep, str, unreachable } from "./github-api";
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
 * Only the Git Data API is used, so every file lands in a single commit. The HTTP calls and the
 * safe error messages live in github-api.ts. Errors added here:
 *   409 repository_in_use    the repository exists and is not a Synkrave export
 *   409 repository_changed   someone pushed while the export was running
 */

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
  /** Commit message. Default "Export blueprint via Synkrave". */
  message?: string;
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
  const baseTreeSha = str(obj(headCommit["tree"])["sha"]);

  const treeItems = files.map((file) => ({
    path: file.path,
    mode: "100644",
    type: "blob",
    content: file.content,
  }));

  const treeResult = expectStatus(
    await api(token, "POST", `/repos/${owner}/${repo}/git/trees`, {
      base_tree: baseTreeSha,
      tree: treeItems,
    }),
    [201],
  );
  const newTreeSha = str(treeResult["sha"]);

  if (newTreeSha === baseTreeSha) {
    return {
      owner,
      repo,
      branch: info.branch,
      repoUrl: info.repoUrl,
      commitSha: null,
      created: info.created,
      unchanged: true,
    };
  }

  const commitResult = expectStatus(
    await api(token, "POST", `/repos/${owner}/${repo}/git/commits`, {
      message: (options.message ?? "Export blueprint via Synkrave").slice(0, 200),
      tree: newTreeSha,
      parents: [headSha],
    }),
    [201],
  );
  const newCommitSha = str(commitResult["sha"]);

  const updateRefResult = await api(token, "PATCH", `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(info.branch)}`, {
    sha: newCommitSha,
    force: false,
  });

  if (updateRefResult.status === 422) {
    throw new HttpError(409, "repository_changed", "Someone else pushed to the repository while the export was running. Try again.");
  }
  expectStatus(updateRefResult, [200]);

  return {
    owner,
    repo,
    branch: info.branch,
    repoUrl: info.repoUrl,
    commitSha: newCommitSha,
    created: info.created,
    unchanged: false,
  };
      }
