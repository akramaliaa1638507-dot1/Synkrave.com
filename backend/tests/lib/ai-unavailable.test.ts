import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../../src/lib/http";

describe("a failed AI provider call", () => {
  it("answers 503 ai_unavailable without the provider's text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Anthropic.APIError.generate(400, { error: { message: "Your credit balance is too low" } }, "secret detail", new Headers());
    const res = { headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() };
    await errorHandler(error, { method: "POST", path: "/api/build/spec" } as never, res as never, vi.fn());
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json.mock.calls[0]?.[0]).toMatchObject({ error: { code: "ai_unavailable" } });
    expect(JSON.stringify(res.json.mock.calls[0]?.[0])).not.toContain("balance");
  });
});
