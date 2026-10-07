import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { ApiError } from "./api";
import { slugify } from "./blueprintExport";
import { createSessionVault } from "./sessionController";

/**
 * Downloads a project as a .zip (backend GET /api/projects/:id/export.zip).
 *
 *   downloadProjectZip(projectId, projectName) -> "downloaded" | "unsupported"
 *
 * - Web: fetches the file with the signed-in person's token, then starts a normal browser
 *   download. A plain link cannot be used because the request needs an Authorization header.
 * - Phone apps ("unsupported"): saving a binary file needs a file-sharing module this project
 *   does not include yet. The same browser download works from synkrave.com on a phone.
 *
 * This file keeps its own small copy of the address rules and reads the saved session itself, so
 * lib/api.ts (a very large file) does not have to change for a binary download. The address
 * rules below must stay in step with resolveApiUrl in lib/api.ts.
 */

const BACKEND_URL = "https://synkrave-backend-engine.vercel.app";

export type ZipDownloadOutcome = "downloaded" | "unsupported";

function resolveBaseUrl(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const isBareOrigin = /^https?:\/\/[^/\s]+$/i.test(fromEnv);
  const isVercelHomepage = /^https?:\/\/(www\.)?vercel\.(app|com)$/i.test(fromEnv);
  if (isBareOrigin && !isVercelHomepage) return fromEnv;
  // On web an empty base means "same origin": vercel.json rewrites /api/* to the backend.
  return Platform.OS === "web" ? "" : BACKEND_URL;
}

export function projectZipFileName(projectName: string): string {
  return `${slugify(projectName)}.zip`;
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

export async function downloadProjectZip(projectId: string, projectName: string): Promise<ZipDownloadOutcome> {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof URL === "undefined") {
    return "unsupported";
  }

  const stored = await createSessionVault(AsyncStorage).load();
  if (stored === null) {
    throw new ApiError(0, "no_session", "Please sign in again to download this project.");
  }

  let response: Response;
  try {
    response = await fetch(`${resolveBaseUrl()}/api/projects/${encodeURIComponent(projectId)}/export.zip`, {
      headers: { Authorization: `Bearer ${stored.token}` },
    });
  } catch {
    throw new ApiError(0, "network_error", "Couldn't reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    throw await readApiError(response);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = projectZipFileName(projectName);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Give the browser a moment to start the download before the address is released.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
