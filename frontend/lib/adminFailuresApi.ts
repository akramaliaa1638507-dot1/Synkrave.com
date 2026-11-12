import { ApiError } from "./api";
import { authedJson } from "./authedFetch";

/**
 * Admin "Failed generations" call (backend routes/adminFailures.ts).
 *
 *   getAdminFailures({ cursor? })  -> newest failed runs first, plus failure counts
 *
 * It lives outside lib/api.ts (a very large file) and uses authedJson, which reads the saved
 * session itself. errorDetail is the admin-only reason saved by the backend, for example
 * "generation_upstream_error: upstream 400 invalid_request_error: Your credit balance is too low ...".
 * It is null for runs that failed before that column existed.
 */

export interface AdminFailure {
  id: string;
  createdAt: string;
  /** null when the user has since deleted their account. */
  userEmail: string | null;
  tier: string;
  templateId: string | null;
  model: string | null;
  runCost: number;
  errorMessage: string | null;
  errorDetail: string | null;
}

export interface AdminFailuresResult {
  failures: AdminFailure[];
  counts: { last24h: number; last7d: number };
  /** Pass this back as `cursor` to load the next page. null when there are no more. */
  nextCursor: string | null;
}

function invalidResponse(): ApiError {
  return new ApiError(0, "invalid_response", "The server sent an unexpected answer.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseFailure(value: unknown): AdminFailure | null {
  if (!isRecord(value)) return null;
  const { id, createdAt, userEmail, tier, templateId, model, runCost, errorMessage, errorDetail } = value;
  if (typeof id !== "string" || typeof createdAt !== "string") return null;
  return {
    id,
    createdAt,
    userEmail: textOrNull(userEmail),
    tier: typeof tier === "string" ? tier : "unknown",
    templateId: textOrNull(templateId),
    model: textOrNull(model),
    runCost: typeof runCost === "number" ? runCost : 1,
    errorMessage: textOrNull(errorMessage),
    errorDetail: textOrNull(errorDetail),
  };
}

export async function getAdminFailures(options: { cursor?: string | null } = {}): Promise<AdminFailuresResult> {
  const query = options.cursor ? `?cursor=${encodeURIComponent(options.cursor)}` : "";
  const data = await authedJson("GET", `/api/admin/failures${query}`);
  if (!isRecord(data) || !Array.isArray(data["failures"])) throw invalidResponse();

  const failures: AdminFailure[] = [];
  for (const item of data["failures"]) {
    const parsed = parseFailure(item);
    if (parsed === null) throw invalidResponse();
    failures.push(parsed);
  }

  const counts = isRecord(data["counts"]) ? data["counts"] : {};
  return {
    failures,
    counts: {
      last24h: typeof counts["last24h"] === "number" ? counts["last24h"] : 0,
      last7d: typeof counts["last7d"] === "number" ? counts["last7d"] : 0,
    },
    nextCursor: typeof data["nextCursor"] === "string" ? data["nextCursor"] : null,
  };
}
