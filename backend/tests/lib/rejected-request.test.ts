import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { REJECTED_MESSAGE, attachUpstreamDetail } from "../../src/lib/failure-detail";
import { HttpError } from "../../src/lib/http";

const apiError = (status: number) => Anthropic.APIError.generate(status, { error: { message: "x" } }, "x", new Headers());
const wrap = (status: number) =>
  attachUpstreamDetail(new HttpError(502, "build_upstream_error", "Try again in a moment."), apiError(status));

describe("rejected AI request", () => {
  it("does not tell the person to retry", () => {
    expect(wrap(400).message).toBe(REJECTED_MESSAGE);
    expect(wrap(401).message).toBe(REJECTED_MESSAGE);
  });

  it("keeps the retry message for busy or broken provider answers", () => {
    expect(wrap(429).message).toBe("Try again in a moment.");
    expect(wrap(529).message).toBe("Try again in a moment.");
  });
});
