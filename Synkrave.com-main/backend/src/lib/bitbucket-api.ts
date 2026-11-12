import { HttpError } from "./http";

/**
 * Low-level Bitbucket Cloud REST helpers shared by bitbucket-push.ts.
 *
 *   bbApi(auth, method, path, body?)  -> { status, text, data, location, rateLimited }
 *   bbExpect(result, [200, 201])      -> nothing, or a safe HttpError
 *   bbJson(result)                    -> the JSON object from a result, or a safe HttpError
 *
 * Bitbucket wants Basic auth: the Atlassian account's email and an API token. `body` is sent as
 * a form when it is URLSearchParams (needed for committing files) and as JSON otherwise.
 *
 * Messages in the errors below are fixed text. Nothing Bitbucket sends back, and never the
 * token, is passed on:
 *   409 git_token_rejected       Bitbucket refused the saved token (revoked or expired)
 *   422 git_permission_denied    the token cannot do this
 *   429 git_provider_rate_limited
 *   502 git_provider_unreachable network failure, timeout, or an unexpected answer
 */

const API = "https://api.bitbucket.org/2.0";
const REQUEST_TIMEOUT_MS = 20_000;

export interface BitbucketAuth {
  email: string;
  token: string;
}

export interface BitbucketResult {
  status: number;
  /** The raw body. Files fetched from /src come back as plain text, not JSON. */
  text: string;
  /** The body parsed as JSON, or null when it is not JSON. */
  data: unknown;
  /** The Location header (a commit made through /src points at the new commit here). */
  location: string | null;
  rateLimited: boolean;
}

export function bbUnreachable(): HttpError {
  return new HttpError(502, "git_provider_unreachable", "Couldn't reach Bitbucket. Try again in a moment.");
}

function bbPermissionDenied(): HttpError {
  return new HttpError(
    422,
    "git_permission_denied",
    "Bitbucket didn't allow this. Check that your token can read your account and workspaces and write to repositories.",
  );
}

export async function bbApi(
  auth: BitbucketAuth,
  method: string,
  path: string,
  body?: URLSearchParams | Record<string, unknown>,
): Promise<BitbucketResult> {
  const basic = Buffer.from(`${auth.email}:${auth.token}`, "utf8").toString("base64");
  const headers: Record<string, string> = {
    Authorization: `Basic ${basic}`,
    Accept: "application/json",
    "User-Agent": "Synkrave",
  };

  let payload: string | undefined;
  if (body instanceof URLSearchParams) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    payload = body.toString();
  } else if (body !== undefined) {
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
    throw bbUnreachable();
  }

  const text = await response.text().catch(() => "");
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: response.status, text, data, location: response.headers.get("location"), rateLimited: response.status === 429 };
}

/** Passes when the status is one of `ok`, otherwise throws a safe HttpError. */
export function bbExpect(result: BitbucketResult, ok: number[]): void {
  if (ok.includes(result.status)) {
    return;
  }
  if (result.rateLimited) {
    throw new HttpError(429, "git_provider_rate_limited", "Bitbucket is limiting requests right now. Try again in a few minutes.");
  }
  if (result.status === 401) {
    throw new HttpError(
      409,
      "git_token_rejected",
      "Bitbucket no longer accepts your saved token. Disconnect Bitbucket and connect it again.",
    );
  }
  if (result.status === 403) {
    throw bbPermissionDenied();
  }
  throw bbUnreachable();
}

export function bbJson(result: BitbucketResult): Record<string, unknown> {
  if (typeof result.data === "object" && result.data !== null && !Array.isArray(result.data)) {
    return result.data as Record<string, unknown>;
  }
  throw bbUnreachable();
}
