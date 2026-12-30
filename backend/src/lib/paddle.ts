import { getEnv } from "../config/env";

export interface PaddleResult {
  /** True for a 2xx answer. */
  ok: boolean;
  /** 0 when Paddle could not be reached: the request may or may not have happened. */
  status: number;
  data: any;
}

/** One call to the Paddle API. Never throws. */
export async function paddleRequest(method: "POST" | "PATCH", path: string, body: unknown): Promise<PaddleResult> {
  const env = getEnv();
  const base = env.PADDLE_ENV === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  try {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.PADDLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const parsed = (await response.json().catch(() => ({}))) as { data?: unknown; error?: unknown };
    if (!response.ok) console.error("[billing] Paddle refused a request", { path, status: response.status, error: parsed.error });
    return { ok: response.ok, status: response.status, data: parsed.data };
  } catch (error) {
    console.error("[billing] could not reach Paddle", { path, error });
    return { ok: false, status: 0, data: undefined };
  }
}
