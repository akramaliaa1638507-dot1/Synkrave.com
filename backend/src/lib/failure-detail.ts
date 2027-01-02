import Anthropic from "@anthropic-ai/sdk";
import { HttpError } from "./http";

/**
 * Short, admin-only notes about why a run failed, saved in generation_history.error_detail.
 *
 * The user-facing message of a failed run is deliberately vague ("The AI engine couldn't be
 * reached."). This module keeps the real reason next to it, so the admin Stats screen can show
 * "credit balance too low" instead of nothing, and Vercel's one-hour log retention stops being the
 * only place the cause lives. error_detail is never sent to the app.
 *
 * What is stored, and what never is:
 * - For an HttpError: its code, plus the upstream provider's status, error type and message when the
 *   failure was a call to the AI provider ("generation_upstream_error: upstream 400
 *   invalid_request_error: Your credit balance is too low ...").
 * - For any other error: only its class name. Messages of unexpected errors (database errors in
 *   particular) can contain query text and user-supplied values, so they are not copied.
 * - Anything that looks like an API key is masked, and everything is cut to the column limit.
 */

/** Longest detail the column accepts (CHECK constraint generation_history_error_detail_length). */
export const MAX_ERROR_DETAIL_CHARS = 300;

/** Provider answers that will not change on a retry: bad request, bad key, no access, unknown model. */
const REJECTED_STATUSES: ReadonlySet<number> = new Set([400, 401, 403, 404]);
export const REJECTED_MESSAGE =
  "The AI engine rejected this request. This is a problem on our side, so trying again will not help yet.";

// Keyed by the error object, so HttpError itself (lib/http.ts) does not need to change.
const upstreamDetails = new WeakMap<object, string>();

function clip(text: string): string {
  const oneLine = text
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-...")
    .replace(/\s+/g, " ")
    .trim();
  return oneLine.length > MAX_ERROR_DETAIL_CHARS ? `${oneLine.slice(0, MAX_ERROR_DETAIL_CHARS - 3)}...` : oneLine;
}

/** One line describing a failed call to the AI provider: status, error type and the provider's message. */
export function describeUpstreamError(error: unknown): string {
  if (error instanceof Anthropic.APIError) {
    const status = typeof error.status === "number" ? String(error.status) : "no status";
    const body = error.error as { error?: { type?: unknown; message?: unknown } } | undefined;
    const type = typeof body?.error?.type === "string" ? ` ${body.error.type}` : "";
    const message = typeof body?.error?.message === "string" ? body.error.message : error.message;
    return clip(`upstream ${status}${type}: ${message}`);
  }
  if (error instanceof Error) {
    return clip(`upstream error: ${error.name}: ${error.message}`);
  }
  return "upstream error: unknown";
}

/**
 * Remembers why a call to the AI provider failed, on the HttpError that replaces it. Use it where
 * the original error would otherwise be thrown away:
 *   throw attachUpstreamDetail(new HttpError(502, "generation_upstream_error", "..."), error);
 */
export function attachUpstreamDetail<T extends object>(wrapper: T, cause: unknown): T {
  // A rejected request is not a connection problem, and "try again" would send the person round in circles.
  if (wrapper instanceof HttpError && cause instanceof Anthropic.APIError && REJECTED_STATUSES.has(cause.status ?? 0)) {
    wrapper.message = REJECTED_MESSAGE;
  }
  upstreamDetails.set(wrapper, describeUpstreamError(cause));
  return wrapper;
}

/** The text to save in generation_history.error_detail for a failed run. Null when there is nothing to say. */
export function failureDetail(error: unknown): string | null {
  if (error instanceof HttpError) {
    const upstream = upstreamDetails.get(error);
    return clip(upstream === undefined ? error.code : `${error.code}: ${upstream}`);
  }
  if (error instanceof Error) {
    return clip(`unexpected: ${error.name}`);
  }
  return null;
}
