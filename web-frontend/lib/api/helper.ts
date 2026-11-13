import { ApiError, apiFetch } from "@/lib/api/client";

/**
 * The free helper chatbot (backend routes/helper-chat.ts), ported from mobile-app/lib/helperChatApi.ts.
 *
 *   GET  /api/helper-chat/status                  -> { limit, used, remaining }  (today, UTC)
 *   POST /api/helper-chat  { message, history? }  -> { success, reply, remaining }
 *
 * HELPER_MAX_MESSAGE_CHARS and HELPER_HISTORY_SENT must stay equal to the server's
 * HELPER_MAX_MESSAGE_CHARS and HELPER_MAX_HISTORY_MESSAGES (backend/src/config/helper-knowledge.ts).
 * The server is the one that enforces them and the daily limit.
 */
export const HELPER_MAX_MESSAGE_CHARS = 500;
export const HELPER_HISTORY_SENT = 6;

export interface HelperTurn {
  role: "user" | "assistant";
  content: string;
}

export interface HelperStatus {
  limit: number;
  used: number;
  remaining: number;
}

export interface HelperAnswer {
  reply: string;
  remaining: number;
}

function invalidResponse(): ApiError {
  return new ApiError({ status: 0, code: "invalid_response", message: "The server sent an unexpected answer." });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when today's free messages are used up (the server answers 429 helper_limit_reached). */
export function isHelperLimit(error: unknown): boolean {
  return error instanceof ApiError && error.code === "helper_limit_reached";
}

export async function fetchHelperStatus(signal?: AbortSignal): Promise<HelperStatus> {
  const data = await apiFetch<unknown>("/api/helper-chat/status", { signal });
  if (!isRecord(data)) throw invalidResponse();
  const { limit, used, remaining } = data;
  if (typeof limit !== "number" || typeof used !== "number" || typeof remaining !== "number") {
    throw invalidResponse();
  }
  return { limit, used, remaining };
}

export async function sendHelperMessage(input: { message: string; history: HelperTurn[] }): Promise<HelperAnswer> {
  const body = input.history.length > 0 ? { message: input.message, history: input.history } : { message: input.message };
  const data = await apiFetch<unknown>("/api/helper-chat", { method: "POST", body });
  if (!isRecord(data) || typeof data["reply"] !== "string" || typeof data["remaining"] !== "number") {
    throw invalidResponse();
  }
  return { reply: data["reply"], remaining: data["remaining"] };
}
