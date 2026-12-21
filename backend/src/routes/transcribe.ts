import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { getEnv } from "../config/env";
import { failureDetail } from "../lib/failure-detail";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { requireAuth } from "../middleware/auth";
import { transcribeLimiter } from "../middleware/rateLimit";

/**
 *   POST /api/voice/transcribe   { audio (base64), mimeType, language }  ->  { success: true, text }
 *
 * Voice typing for phones whose own speech service does not work (Android Chrome often cancels it).
 * The web app records a short clip and sends it here; the text goes back into the prompt box.
 * Signed-in people only. The recording is held in memory for this request and never stored or logged.
 * It is sent to OpenAI to be turned into text. Off (503 voice_unavailable) until OPENAI_API_KEY is set.
 */

/** About 30 seconds of speech at phone quality is under 300 KB. Base64 makes it a third larger. */
export const MAX_AUDIO_BASE64_CHARS = 700_000;
/** The body limit app.ts sets for this one path. */
export const TRANSCRIBE_BODY_LIMIT = "1mb";

const EXTENSION: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav" };
const MODEL = "gpt-4o-mini-transcribe";
const TIMEOUT_MS = 25_000;

const bodySchema = z.strictObject({
  audio: z.string().min(100, "The recording is empty.").max(MAX_AUDIO_BASE64_CHARS, "The recording is too long."),
  mimeType: z.string().transform((value) => value.split(";")[0]!.trim().toLowerCase()),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, "Unknown language."),
});

const router = Router();

router.post(
  "/voice/transcribe",
  requireAuth,
  transcribeLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const body = parseBody(bodySchema, req.body);
    const extension = EXTENSION[body.mimeType];
    if (extension === undefined) throw new HttpError(400, "unsupported_audio", "This recording format isn't supported.");

    const apiKey = getEnv().OPENAI_API_KEY;
    if (apiKey === undefined) {
      throw new HttpError(503, "voice_unavailable", "Voice typing isn't available right now. Please type your request.");
    }

    const bytes = Buffer.from(body.audio, "base64");
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: body.mimeType }), `voice.${extension}`);
    form.append("model", MODEL);
    form.append("language", body.language.slice(0, 2).toLowerCase());
    form.append("response_format", "json");

    let text = "";
    try {
      const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        // The provider's reply can echo request details, so only the status goes to the log.
        console.error("[transcribe] provider status", response.status);
        throw new Error(`provider status ${response.status}`);
      }
      const data = (await response.json()) as { text?: unknown };
      text = typeof data.text === "string" ? data.text.trim() : "";
    } catch (error) {
      console.error("[transcribe] failed:", failureDetail(error));
      throw new HttpError(502, "transcribe_upstream_error", "Voice typing couldn't be reached. Try again in a moment.");
    }

    res.status(200).json({ success: true, text: text.slice(0, 2000) });
  }),
);

export default router;
