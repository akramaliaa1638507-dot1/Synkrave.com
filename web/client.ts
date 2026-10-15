/**
 * The one way the web app talks to the backend.
 *
 * Same-origin by default: paths start with /api/ and next.config.ts forwards them to the backend,
 * so the session cookie belongs to this site. Set NEXT_PUBLIC_API_URL to call the backend directly
 * from another origin instead; the request then sends credentials and the backend's CORS_ORIGIN
 * must list this site.
 *
 * Every request carries X-Synkrave-Client: web. That header is what makes the backend answer
 * sign-in with an HttpOnly cookie instead of a token in the body.
 */
export const WEB_CLIENT_HEADER = "X-Synkrave-Client";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");

export interface ApiErrorDetail {
  path?: string;
  message: string;
}

interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  requestId?: string | undefined;
  retryAfterSeconds?: number | undefined;
  details?: ApiErrorDetail[] | undefined;
}

/**
 * status 0 means the request never got an answer (offline, blocked, DNS). Any other status is
 * what the server sent. A 503 means the database could not be checked: it is NOT a sign-out.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly details: ApiErrorDetail[] | undefined;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.retryAfterSeconds = init.retryAfterSeconds;
    this.details = init.details;
  }
}

/** True only for a real "you are not signed in" answer. Never true for 503 or a network failure. */
export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** True when trying again later may work: no answer at all, or a server-side problem. */
export function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

/** TanStack Query retry rule: never retry a 4xx (it will not change), at most twice otherwise. */
export function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  signal?: AbortSignal | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readDetails(value: unknown): ApiErrorDetail[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const details: ApiErrorDetail[] = [];
  for (const item of value) {
    if (isRecord(item) && typeof item.message === "string") {
      details.push(typeof item.path === "string" ? { path: item.path, message: item.message } : { message: item.message });
    }
  }
  return details;
}

function retryAfter(response: Response): number | undefined {
  const raw = Number(response.headers.get("Retry-After"));
  return Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : undefined;
}

function errorFrom(response: Response, parsed: unknown): ApiError {
  const body = isRecord(parsed) && isRecord(parsed.error) ? parsed.error : undefined;
  const bodyId = body !== undefined && typeof body.id === "string" ? body.id : undefined;
  return new ApiError({
    status: response.status,
    code: body !== undefined && typeof body.code === "string" ? body.code : "bad_response",
    message:
      body !== undefined && typeof body.message === "string"
        ? body.message
        : "Something went wrong. Please try again.",
    requestId: bodyId ?? response.headers.get("X-Request-Id") ?? undefined,
    retryAfterSeconds: retryAfter(response),
    details: body !== undefined ? readDetails(body.details) : undefined,
  });
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (!path.startsWith("/api/")) {
    throw new Error(`apiFetch paths must start with /api/ (got ${path})`);
  }

  const headers = new Headers({ Accept: "application/json", [WEB_CLIENT_HEADER]: "web" });
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      signal: options.signal,
      credentials: API_BASE === "" ? "same-origin" : "include",
      cache: "no-store",
    });
  } catch (error) {
    // A cancelled request is not a failure. Let the caller (TanStack Query) see the abort itself.
    if (options.signal?.aborted === true) throw error;
    throw new ApiError({ status: 0, code: "network_error", message: "Couldn't reach the server. Check your connection." });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = undefined;
  }

  if (!response.ok) {
    throw errorFrom(response, parsed);
  }
  if (parsed === undefined) {
    // A success status with a body that is not JSON (for example a gateway page). Do not guess.
    throw new ApiError({
      status: response.status,
      code: "bad_response",
      message: "The server sent an unexpected answer. Please try again.",
      requestId: response.headers.get("X-Request-Id") ?? undefined,
    });
  }
  return parsed as T;
}
