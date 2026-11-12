import { bbApi, bbExpect, bbJson, type BitbucketAuth } from "./bitbucket-api";
import type { ExportFile } from "./export-bundle";
import { obj, str } from "./github-api";
import type { PushResult } from "./github-push";
import { HttpError } from "./http";

/**
 * Pushes an export to a Bitbucket Cloud repository as one commit, with the person's own token.
 *
 *   pushToBitbucket({ credential, repo, visibility, workspace?, description?, files }) -> PushResult
 *
 * The same rules as lib/github-push.ts:
 *   - Repository missing -> created (private unless asked). Repository exists -> only used if it
 *     holds synkrave.json at the root (an earlier Synkrave export). Anything else is refused (409),
 *     so an export never mixes files into someone's unrelated project.
 *   - All files go in ONE commit on the main branch. Files are added or replaced, others are left alone.
 *   - Same content as the repository already has -> no commit (`unchanged: true`).
 *
 * The workspace is the one given, or else the first workspace the person owns. The result uses
 * the same shape as GitHub's (`owner` holds the workspace) so the app can show both alike.
 *
 * Bitbucket's commit endpoint takes the files as form fields named after their paths. Export
 * paths never collide with its reserved field names (message, branch, author, parents, files).
 *
 *   409 repository_in_use     the repository exists and is not a Synkrave export
 *   422 bitbucket_no_workspace  no workspace could be found for this account
 */

const MARKER_FILE = "synkrave.json";
const DEFAULT_BRANCH = "main";
const MAX_DESCRIPTION_CHARS = 350;

export interface BitbucketPushOptions {
  credential: { token: string; email: string };
  /** Lowercase repository name. */
  repo: string;
  visibility: "private" | "public";
  workspace?: string;
  description?: string;
  files: ExportFile[];
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function defaultWorkspace(auth: BitbucketAuth): Promise<string> {
  for (const query of ["role=owner&pagelen=1", "pagelen=1"]) {
    const result = await bbApi(auth, "GET", `/workspaces?${query}`);
    bbExpect(result, [200]);
    const values = bbJson(result)["values"];
    const first = Array.isArray(values) ? obj(values[0]) : {};
    const slug = str(first["slug"]);
    if (slug !== "") return slug;
  }
  throw new HttpError(
    422,
    "bitbucket_no_workspace",
    "Couldn't find a Bitbucket workspace for this account. Enter your workspace name.",
  );
}

interface RepoInfo {
  branch: string;
  repoUrl: string;
  created: boolean;
}

function repoUrlOf(data: Record<string, unknown>, workspace: string, repo: string): string {
  return str(obj(obj(data["links"])["html"])["href"]) || `https://bitbucket.org/${workspace}/${repo}`;
}

async function createRepository(auth: BitbucketAuth, workspace: string, options: BitbucketPushOptions): Promise<RepoInfo> {
  const result = await bbApi(auth, "POST", `/repositories/${workspace}/${options.repo}`, {
    scm: "git",
    is_private: options.visibility === "private",
    description: (options.description ?? "").slice(0, MAX_DESCRIPTION_CHARS),
  });
  if (result.status === 400 || result.status === 409) {
    throw new HttpError(409, "repository_in_use", "A repository with this name can't be created. Pick another name.");
  }
  bbExpect(result, [200, 201]);
  return { branch: DEFAULT_BRANCH, repoUrl: repoUrlOf(bbJson(result), workspace, options.repo), created: true };
}

async function openExistingRepository(
  auth: BitbucketAuth,
  workspace: string,
  repo: string,
  data: Record<string, unknown>,
): Promise<RepoInfo> {
  const branch = str(obj(data["mainbranch"])["name"]) || DEFAULT_BRANCH;
  const marker = await bbApi(auth, "GET", `/repositories/${workspace}/${repo}/src/${encodeURIComponent(branch)}/${MARKER_FILE}`);
  if (marker.status === 404) {
    throw new HttpError(
      409,
      "repository_in_use",
      "A repository with this name already exists and wasn't created by a Synkrave export. Pick another name.",
    );
  }
  bbExpect(marker, [200]);
  return { branch, repoUrl: repoUrlOf(data, workspace, repo), created: false };
}

async function findOrCreateRepository(auth: BitbucketAuth, workspace: string, options: BitbucketPushOptions): Promise<RepoInfo> {
  const existing = await bbApi(auth, "GET", `/repositories/${workspace}/${options.repo}`);
  if (existing.status === 404) {
    return createRepository(auth, workspace, options);
  }
  bbExpect(existing, [200]);
  return openExistingRepository(auth, workspace, options.repo, bbJson(existing));
}

/** True when every file already has exactly this content on the branch. */
async function everythingMatches(auth: BitbucketAuth, workspace: string, info: RepoInfo, options: BitbucketPushOptions): Promise<boolean> {
  const checks = await Promise.all(
    options.files.map(async (file) => {
      const result = await bbApi(
        auth,
        "GET",
        `/repositories/${workspace}/${options.repo}/src/${encodeURIComponent(info.branch)}/${encodePath(file.path)}`,
      );
      if (result.status === 404) return false;
      bbExpect(result, [200]);
      return result.text === file.content;
    }),
  );
  return checks.every(Boolean);
}

export async function pushToBitbucket(options: BitbucketPushOptions): Promise<PushResult> {
  const auth: BitbucketAuth = { email: options.credential.email, token: options.credential.token };
  const workspace = options.workspace ?? (await defaultWorkspace(auth));
  const info = await findOrCreateRepository(auth, workspace, options);

  const result = { owner: workspace, repo: options.repo, branch: info.branch, repoUrl: info.repoUrl, created: info.created };

  if (!info.created && (await everythingMatches(auth, workspace, info, options))) {
    return { ...result, commitSha: null, unchanged: true };
  }

  const form = new URLSearchParams();
  form.set("message", info.created ? "Add Synkrave export" : "Update from Synkrave");
  form.set("branch", info.branch);
  for (const file of options.files) {
    form.set(file.path, file.content);
  }

  const commit = await bbApi(auth, "POST", `/repositories/${workspace}/${options.repo}/src`, form);
  bbExpect(commit, [201]);

  // The new commit's address ends with its hash, for example .../commit/<hash>.
  const hash = commit.location?.split("/").filter(Boolean).pop() ?? "";
  return { ...result, commitSha: /^[0-9a-f]{7,64}$/.test(hash) ? hash : null, unchanged: false };
}
