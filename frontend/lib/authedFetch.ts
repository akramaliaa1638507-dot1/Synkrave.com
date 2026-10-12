import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { ApiError } from "./api";
import { COOKIE_SESSION, WEB_CLIENT_HEADER } from "./cookieSession";
import { createSessionVault } from "./sessionController";

/**
 * Signed-in requests for features that live outside lib/api.ts (project export, Git connections).
 *
 *   authedRequest(method, path, body?) -> Response   (already checked: a failed status throws ApiError)
 *   authedJson(method, path, body?)    -> the parsed JSON body (unknown), or undefined when empty
 *
 * It reads the saved session itself, so lib/api.ts (a very large file whose token is private)
 * does not have to change. The address rules in resolveBaseUrl must stay in step with
 * resolveApiUrl in lib/api.ts.
 */

const BACKEND_URL = "https://synkrave-backend-engine.vercel.app";

export function resolveBaseUrl(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const isBareOrigin = /^https?:\/\/[^/\s]+$/i.test(fromEnv);
  const isVercelHomepage = /^https?:\/\/(www\.)?vercel\.(app|com)$/i.test(fromEnv);
  if (isBareOrigin && !isVercelHomepage) return fromEnv;
  // On web an empty base means "same origin": vercel.json rewrites /api/* to the backend.
  return Platform.OS === "web" ? "" : BACKEND_URL;
}

/** Turns the backend's { error: { code, message } } body into an ApiError. */
async function readApiError(response: Response): Promise<ApiError> {
  let code = "unknown_error";
  let message = `Request failed with status ${response.status}`;
  try {
    const data: unknown = await response.json();
    if (typeof data === "object" && data !== null && "error" in data) {
      const err = (data as { error?: { code?: unknown; message?: unknown } }).error;
      if (typeof err?.code === "string") code = err.code;
      if (typeof err?.message === "string") message = err.message;
    }
  } catch {
    // Not JSON (for example a platform error page). Keep the generic message.
  }
  return new ApiError(response.status, code, message);
}

export async function authedRequest(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (COOKIE_SESSION) {
    // Web: the browser sends the HttpOnly session cookie by itself. There is no token to read.
    headers[WEB_CLIENT_HEADER] = "web";
  } else {
    const stored = await createSessionVault(AsyncStorage).load();
    if (stored === null) {
      throw new ApiError(0, "no_session", "Please sign in again.");
    }
    headers["Authorization"] = `Bearer ${stored.token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${resolveBaseUrl()}${path}`, {
      method,
      headers,
      ...(COOKIE_SESSION ? { credentials: "same-origin" as const } : {}),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network_error", "Couldn't reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    throw await readApiError(response);
  }
  return response;
}

export async function authedJson(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await authedRequest(method, path, body);
  const text = await response.text();
  if (text === "") {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(response.status, "invalid_response", "The server sent an unexpected answer.");
  }
}
