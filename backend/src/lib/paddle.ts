import { getEnv } from "../config/env";
import { HttpError } from "./http";

/** POST to the Paddle Billing API. The API key stays on the server. */
export async function paddlePost(path: string, body: unknown): Promise<any> {
  const env = getEnv();
  if (!env.PADDLE_API_KEY) throw new HttpError(503, "billing_not_configured", "Billing isn't configured yet.");
  const base = env.PADDLE_ENV === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
  const res = await fetch(base + path, {
    method: "POST",
    headers: { authorization: `Bearer ${env.PADDLE_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.data) {
    console.error("[paddle] request failed", { path, status: res.status, code: json?.error?.code });
    throw new HttpError(502, "billing_provider_error", "The payment service didn't respond properly. Please try again.");
  }
  return json.data;
}
