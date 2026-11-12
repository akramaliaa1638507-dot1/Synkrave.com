import { ApiError, isApiError } from "./api";
import { authedJson } from "./authedFetch";

/**
 * Free helper chatbot calls (backend routes/helper-chat.ts).
 *
 *   getHelperStatus()                        -> how many messages are left today
 *   sendHelperMessage({ message, history })  -> the helper's answer and the messages left
 *
 * Lives outside lib/api.ts (a very large file) and uses authedJson, which reads the saved session
 * itself. HELPER_MAX_MESSAGE_CHARS must stay equal to the server's HELPER_MAX_MESSAGE_CHARS in
 * backend/src/config/helper-knowledge.ts; the server is the one that enforces it.
 */

export const HELPER_MAX_MESSAGE_CHARS = 500;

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
  return new ApiError(0, "invalid_response", "The server sent an unexpected answer.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when today's free messages are used up (the server answers 429 helper_limit_reached). */
export function isHelperLimit(error: unknown): boolean {
  return isApiError(error) && error.code === "helper_limit_reached";
}

export async function getHelperStatus(): Promise<HelperStatus> {
  const data = await authedJson("GET", "/api/helper-chat/status");
  if (!isRecord(data)) throw invalidResponse();
  const { limit, used, remaining } = data;
  if (typeof limit !== "number" || typeof used !== "number" || typeof remaining !== "number") {
    throw invalidResponse();
  }
  return { limit, used, remaining };
}

export async function sendHelperMessage(input: { message: string; history: HelperTurn[] }): Promise<HelperAnswer> {
  const body = input.history.length > 0 ? { message: input.message, history: input.history } : { message: input.message };
  const data = await authedJson("POST", "/api/helper-chat", body);
  if (!isRecord(data) || typeof data["reply"] !== "string" || typeof data["remaining"] !== "number") {
    throw invalidResponse();
  }
  return { reply: data["reply"], remaining: data["remaining"] };
}
