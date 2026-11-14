import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { MAX_CUSTOM_PROMPT_CHARS } from "../config/template-types";
import { detectKind } from "../lib/detect-kind";
import { asyncHandler, parseBody } from "../lib/http";
import { requireAuth } from "../middleware/auth";
import { generateStatusLimiter } from "../middleware/rateLimit";

/**
 *   POST /api/generate/detect-kind   { prompt }  ->  { success: true, kind: <kind> | null }
 *
 * Tells the home screen what the prompt looks like (website, app, website_app, web_platform,
 * automation or agent) before the person presses Generate. null means "not sure, ask the person". It spends no
 * credit and calls no AI. It is advice only: the kind that is generated comes from the template
 * the client starts, so this cannot be used to get around a plan limit.
 */

const bodySchema = z.strictObject({
  prompt: z.string().max(MAX_CUSTOM_PROMPT_CHARS),
});

const router = Router();

router.post(
  "/generate/detect-kind",
  requireAuth,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const input = parseBody(bodySchema, req.body);
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, kind: detectKind(input.prompt) });
  }),
);

export default router;
