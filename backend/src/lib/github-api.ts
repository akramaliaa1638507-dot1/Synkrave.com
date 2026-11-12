import { HttpError } from "./http";

/**
 * Low-level GitHub REST helpers shared by github-push.ts and bitbucket-push.ts.
 *
 *   api(token, method, path, body?)   -> { status, data, rateLimited }
 *   expectStatus(result, [200, 201])  -> the JSON object from the result, or a safe HttpError
 *   obj(value) / str(value)           -> safe readers for untyped JSON
 *
 * Messages in the errors below are fixed text. Nothing GitHub sends back, and never the
 * token, is passed on:
 *   409 git_token_rejected        GitHub refused the saved token (revoked or expired)
 *   422 git_permission_denied     the token cannot do this
 *   429 git_provider_rate_limited
 *   502 git_provider_unreachable  network failure, timeout, or an unexpected answer
 */

const API = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 20_000;

export interface GitHubResult {
  status: number;
  /** The body parsed as JSON, or null when it is not JSON. */
  data: unknown;
  rateLimited: boolean;
}

export function unreachable(): HttpError {
  return new HttpError(502, "git_provider_unreachable", "Couldn't reach GitHub. Try again in a moment.");
}

export function permissionDenied(): HttpError {
  return new HttpError(
    422,
    "git_permission_denied",
    "GitHub didn't allow this. Check that your token has the \"repo\" permission (or read and write access to repository contents).",
  );
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function obj(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function api(
  token: string,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<GitHubResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "Synkrave",
  };

  let payload: string | undefined;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: payload,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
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

  const rateLimited =
    response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
  return { status: response.status, data, rateLimited };
}

/** Passes when the status is one of `ok` and returns the JSON object, otherwise throws a safe HttpError. */
export function expectStatus(result: GitHubResult, ok: number[]): Record<string, unknown> {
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
