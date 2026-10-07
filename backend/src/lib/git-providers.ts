import type { GitProvider } from "../db/schema/git-connections";
import { SecretBoxError } from "./secret-box";
import { HttpError } from "./http";

/**
 * Talks to GitHub and Bitbucket to check an access token before it is saved.
 *
 *   verifyGitCredential(provider, credential) -> { login }   (the account name to show in the app)
 *
 * People connect by pasting a token, so no OAuth app has to be registered.
 *
 *   GitHub     a personal access token. Classic tokens need the "repo" permission (checked here
 *              through the X-OAuth-Scopes header). Fine-grained tokens send no scope header, so
 *              they are accepted as long as GitHub itself accepts them.
 *   Bitbucket  an Atlassian API token plus the email address of that Atlassian account, sent as
 *              Basic auth. The email is stored together with the token.
 *
 * Nothing here logs or returns the token. Provider failures become HttpErrors with messages
 * that are safe to show:
 *   422 invalid_git_token             the provider refused the token
 *   422 git_token_missing_permission  a classic GitHub token without the "repo" scope
 *   429 git_provider_rate_limited
 *   502 git_provider_unreachable      network failure, timeout, or an unexpected answer
 */

export interface GitCredential {
  token: string;
  /** Required for Bitbucket (Basic auth), unused for GitHub. */
  email?: string;
}

export interface VerifiedAccount {
  login: string;
}

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_LOGIN_CHARS = 100;

const PROVIDER_LABELS: Record<GitProvider, string> = {
  github: "GitHub",
  bitbucket: "Bitbucket",
};

function unreachable(provider: GitProvider): HttpError {
  return new HttpError(
    502,
    "git_provider_unreachable",
    `Couldn't reach ${PROVIDER_LABELS[provider]}. Try again in a moment.`,
  );
}

function invalidToken(provider: GitProvider): HttpError {
  return new HttpError(
    422,
    "invalid_git_token",
    `${PROVIDER_LABELS[provider]} didn't accept this token. Check it and try again.`,
  );
}

async function callProvider(provider: GitProvider, url: string, headers: Record<string, string>): Promise<Response> {
  try {
    return await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw unreachable(provider);
  }
}

async function readObject(provider: GitProvider, response: Response): Promise<Record<string, unknown>> {
  const data: unknown = await response.json().catch(() => null);
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw unreachable(provider);
  }
  return data as Record<string, unknown>;
}

function cleanLogin(provider: GitProvider, value: unknown): string {
  const login = typeof value === "string" ? value.trim().slice(0, MAX_LOGIN_CHARS) : "";
  if (login === "") {
    throw unreachable(provider);
  }
  return login;
}

async function verifyGitHub(credential: GitCredential): Promise<VerifiedAccount> {
  const response = await callProvider("github", "https://api.github.com/user", {
    Authorization: `Bearer ${credential.token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Synkrave",
  });

  if (response.status === 401) {
    throw invalidToken("github");
  }
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
    throw new HttpError(429, "git_provider_rate_limited", "GitHub is limiting requests right now. Try again in a few minutes.");
  }
  if (response.status === 403) {
    throw invalidToken("github");
  }
  if (!response.ok) {
    throw unreachable("github");
  }

  // Classic tokens list their permissions here. Fine-grained tokens send no header at all.
  const scopeHeader = response.headers.get("x-oauth-scopes");
  if (scopeHeader !== null) {
    const scopes = scopeHeader.split(",").map((scope) => scope.trim());
    if (!scopes.includes("repo")) {
      throw new HttpError(
        422,
        "git_token_missing_permission",
        'This GitHub token can\'t write to repositories. Create a token with the "repo" permission and try again.',
      );
    }
  }

  const body = await readObject("github", response);
  return { login: cleanLogin("github", body["login"]) };
}

async function verifyBitbucket(credential: GitCredential): Promise<VerifiedAccount> {
  if (credential.email === undefined || credential.email === "") {
    throw new HttpError(400, "email_required", "Bitbucket needs the email address of your Atlassian account.");
  }

  const basic = Buffer.from(`${credential.email}:${credential.token}`, "utf8").toString("base64");
  const response = await callProvider("bitbucket", "https://api.bitbucket.org/2.0/user", {
    Authorization: `Basic ${basic}`,
    Accept: "application/json",
    "User-Agent": "Synkrave",
  });

  if (response.status === 401 || response.status === 403) {
    throw invalidToken("bitbucket");
  }
  if (response.status === 429) {
    throw new HttpError(429, "git_provider_rate_limited", "Bitbucket is limiting requests right now. Try again in a few minutes.");
  }
  if (!response.ok) {
    throw unreachable("bitbucket");
  }

  const body = await readObject("bitbucket", response);
  return { login: cleanLogin("bitbucket", body["nickname"] ?? body["display_name"] ?? body["username"]) };
}

export async function verifyGitCredential(provider: GitProvider, credential: GitCredential): Promise<VerifiedAccount> {
  return provider === "github" ? verifyGitHub(credential) : verifyBitbucket(credential);
}

/* -------------------------------------------------------------------------- */
/* What gets encrypted and stored                                             */
/* -------------------------------------------------------------------------- */

export function serializeCredential(credential: GitCredential): string {
  return JSON.stringify(credential.email === undefined ? { token: credential.token } : { token: credential.token, email: credential.email });
}

/** Throws SecretBoxError when the decrypted text is not a credential this code wrote. */
export function parseCredential(text: string): GitCredential {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SecretBoxError();
  }
  if (typeof data !== "object" || data === null) {
    throw new SecretBoxError();
  }
  const { token, email } = data as { token?: unknown; email?: unknown };
  if (typeof token !== "string" || token === "") {
    throw new SecretBoxError();
  }
  return typeof email === "string" && email !== "" ? { token, email } : { token };
}
