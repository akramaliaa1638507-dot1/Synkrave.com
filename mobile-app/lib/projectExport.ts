import { Platform } from "react-native";
import { authedRequest } from "./authedFetch";
import { slugify } from "./blueprintExport";

/**
 * Downloads a project as a .zip (backend GET /api/projects/:id/export.zip).
 *
 *   downloadProjectZip(projectId, projectName) -> "downloaded" | "unsupported"
 *
 * - Web: fetches the file with the signed-in person's token (lib/authedFetch.ts), then starts a
 *   normal browser download. A plain link cannot be used because the request needs an
 *   Authorization header.
 * - Phone apps ("unsupported"): saving a binary file needs a file-sharing module this project
 *   does not include yet. The same browser download works from synkrave.com on a phone.
 */

export type ZipDownloadOutcome = "downloaded" | "unsupported";

export function projectZipFileName(projectName: string): string {
  return `${slugify(projectName)}.zip`;
}

export async function downloadProjectZip(projectId: string, projectName: string): Promise<ZipDownloadOutcome> {
  if (Platform.OS !== "web" || typeof document === "undefined" || typeof URL === "undefined") {
    return "unsupported";
  }

  const response = await authedRequest("GET", `/api/projects/${encodeURIComponent(projectId)}/export.zip`);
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
