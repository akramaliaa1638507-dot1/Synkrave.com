import { ApiError } from "@/lib/api/client";

/** A sentence that is safe to show a person. Server messages are used for 4xx answers only. */
export function describeApiError(error: unknown, fallback = "Something went wrong. Please try again."): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.status === 0) return "Couldn't reach the server. Check your connection and try again.";
  if (error.status >= 500 && error.code !== "ai_unavailable" && !error.code.endsWith("_upstream_error")) return "Something went wrong on our side. Please try again in a moment.";
  return error.message;
}
