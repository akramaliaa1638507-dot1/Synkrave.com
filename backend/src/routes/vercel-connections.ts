import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { deleteVercelConnection, getVercelConnection, saveVercelConnection } from "../lib/vercel-connections";
import { verifyVercelToken, type VercelAuth } from "../lib/vercel-api";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter } from "../middleware/rateLimit";

/**
 * The saved Vercel connection, used to deploy a website preview.
 *
 *   GET    /api/vercel/connection   -> { connection: { accountLogin, teamId, ... } | null }
 *   PUT    /api/vercel/connection   { token, teamId? } -> checks the token with Vercel, saves it
 *                                     encrypted, returns the connection
 *   DELETE /api/vercel/connection   -> disconnects
 *
 * One connection per person. Connecting again replaces it. `teamId` ("team_...") is optional:
 * leave it out to deploy into the personal account.
 *
 * The token is never returned, logged or echoed in an error. A token Vercel refuses is a 422 and
 * nothing is saved. Without GIT_TOKEN_SECRET production answers 503 before any call to Vercel is
 * made (see lib/secret-box.ts).
 *
 * Errors: 404 connection_not_found, 400 invalid_request, 422 invalid_vercel_token /
 * vercel_team_not_accessible, 429 vercel_rate_limited, 502 vercel_unreachable,
 * 503 git_connections_unavailable.
 */

const connectSchema = z.strictObject({
  token: z
    .string()
    .trim()
    .min(8)
    .max(1000)
    .regex(/^\S+$/, "The token must not contain spaces."),
  teamId: z
    .string()
    .trim()
    .regex(/^team_[A-Za-z0-9]+$/, "A team id looks like team_abc123.")
    .max(100)
    .optional(),
});

const router = Router();

router.get(
  "/vercel/connection",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const connection = await getVercelConnection(user.id);
    res.status(200).json({ success: true, connection });
  }),
);

router.put(
  "/vercel/connection",
  requireAuth,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);

    // Fail early, before the person's token is sent anywhere, if we could not store it safely.
    assertSecretBoxConfigured();

    const input = parseBody(connectSchema, req.body ?? {});
    const auth: VercelAuth = input.teamId === undefined ? { token: input.token } : { token: input.token, teamId: input.teamId };

    const account = await verifyVercelToken(auth);
    const connection = await saveVercelConnection(user.id, auth, account.login);
    res.status(200).json({ success: true, connection });
  }),
);

router.delete(
  "/vercel/connection",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const removed = await deleteVercelConnection(user.id);
    if (!removed) {
      throw new HttpError(404, "connection_not_found", "You haven't connected Vercel.");
    }
    res.status(200).json({ success: true });
  }),
);

export default router;
