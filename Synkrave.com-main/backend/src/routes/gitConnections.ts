import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { GIT_PROVIDERS, type GitProvider } from "../db";
import { deleteGitConnection, listGitConnections, saveGitConnection } from "../lib/git-connections";
import { verifyGitCredential, type GitCredential } from "../lib/git-providers";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter } from "../middleware/rateLimit";

/**
 * Saved GitHub / Bitbucket connections, used later to push an export to a repository.
 *
 *   GET    /api/git/connections                   -> { connections: [{ provider, accountLogin, ... }] }
 *   PUT    /api/git/connections/:provider         { token, email? } -> checks the token with the
 *                                                  provider, saves it encrypted, returns the connection
 *   DELETE /api/git/connections/:provider         -> disconnects
 *
 * :provider is "github" or "bitbucket". Connecting again replaces the old connection.
 * Bitbucket also needs `email` (the Atlassian account's address, used with the API token).
 *
 * The token is never returned, logged or echoed in an error. A token the provider refuses is a
 * 422 and nothing is saved. Without GIT_TOKEN_SECRET production answers 503 before any
 * provider call is made (see lib/secret-box.ts).
 *
 * Rate limited per person (providerActionLimiter on PUT), because each PUT sends a token to the provider.
 *
 * Errors: 404 unknown_provider / connection_not_found, 400 invalid_request / email_required,
 * 422 invalid_git_token / git_token_missing_permission, 429 git_provider_rate_limited,
 * 502 git_provider_unreachable, 503 git_connections_unavailable.
 */

const connectSchema = z.strictObject({
  token: z
    .string()
    .trim()
    .min(8)
    .max(1000)
    .regex(/^\S+$/, "The token must not contain spaces."),
  email: z.string().trim().max(320).pipe(z.email()).optional(),
});

const router = Router();

function readProvider(req: Request): GitProvider {
  const raw = req.params["provider"];
  const found = GIT_PROVIDERS.find((provider) => provider === raw);
  if (found === undefined) {
    throw new HttpError(404, "unknown_provider", "Unknown provider. Use github or bitbucket.");
  }
  return found;
}

router.get(
  "/git/connections",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const connections = await listGitConnections(user.id);
    res.status(200).json({ success: true, connections });
  }),
);

router.put(
  "/git/connections/:provider",
  requireAuth,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const provider = readProvider(req);

    // Fail early, before the person's token is sent anywhere, if we could not store it safely.
    assertSecretBoxConfigured();

    const input = parseBody(connectSchema, req.body ?? {});
    if (provider === "bitbucket" && input.email === undefined) {
      throw new HttpError(400, "email_required", "Bitbucket needs the email address of your Atlassian account.");
    }

    const credential: GitCredential =
      provider === "bitbucket" && input.email !== undefined
        ? { token: input.token, email: input.email }
        : { token: input.token };

    const account = await verifyGitCredential(provider, credential);
    const connection = await saveGitConnection(user.id, provider, credential, account.login);
    res.status(200).json({ success: true, connection });
  }),
);

router.delete(
  "/git/connections/:provider",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const provider = readProvider(req);

    const removed = await deleteGitConnection(user.id, provider);
    if (!removed) {
      throw new HttpError(404, "connection_not_found", "You haven't connected this provider.");
    }
    res.status(200).json({ success: true });
  }),
);

export default router;
