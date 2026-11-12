import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { pushToBitbucket } from "../lib/bitbucket-push";
import { exportErrorToHttp } from "../lib/export-http";
import { completeExport, failExport, startExport } from "../lib/export-history";
import { buildProjectExport } from "../lib/export-project";
import { loadGitCredential } from "../lib/git-connections";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter } from "../middleware/rateLimit";

/**
 * POST /api/projects/:projectId/export/bitbucket   { repo?, visibility?, workspace? }
 *
 * Pushes the project's latest blueprint (the same files as the ZIP download) to the signed-in
 * person's Bitbucket as one commit. Needs a saved Bitbucket connection (routes/gitConnections.ts).
 *
 *   repo         lowercase repository name. Default: the project's name as a slug.
 *   visibility   "private" (default) or "public". Only used when the repository is created.
 *   workspace    Bitbucket workspace name. Default: the first workspace the account owns.
 *
 * Works like the GitHub export (routes/projectExportGithub.ts): the first export creates the
 * repository, later ones add a commit or report that nothing changed, and a repository that was
 * not made by a Synkrave export is refused. Every attempt is recorded in export_history.
 *
 * Response: { success: true, result: { repoUrl, owner, repo, branch, commitSha, created, unchanged } }
 * where `owner` is the workspace.
 *
 * Errors: 404 project_not_found, 409 bitbucket_not_connected / git_token_rejected / repository_in_use /
 * git_connection_unreadable, 422 nothing_to_export / git_permission_denied / bitbucket_no_workspace,
 * 413 export_too_large, 429 git_provider_rate_limited, 502 git_provider_unreachable,
 * 503 git_connections_unavailable.
 */

const projectIdSchema = z.uuid();

const exportSchema = z.strictObject({
  repo: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9][a-z0-9._-]*$/, "Use lowercase letters, digits, dots, dashes and underscores.")
    .optional(),
  visibility: z.enum(["private", "public"]).default("private"),
  workspace: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "That workspace name isn't valid.")
    .optional(),
});

const router = Router();

router.post(
  "/projects/:projectId/export/bitbucket",
  requireAuth,
  providerActionLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const parsedId = projectIdSchema.safeParse(req.params["projectId"]);
    if (!parsedId.success) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    assertSecretBoxConfigured();
    const input = parseBody(exportSchema, req.body ?? {});

    const [project] = await db
      .select({ name: projects.name, description: projects.description, latestBlueprint: projects.latestBlueprint })
      .from(projects)
      .where(and(eq(projects.id, parsedId.data), eq(projects.userId, user.id)));
    if (project === undefined) {
      throw new HttpError(404, "project_not_found", "Project not found.");
    }

    const connection = await loadGitCredential(user.id, "bitbucket");
    if (connection === null) {
      throw new HttpError(409, "bitbucket_not_connected", "Connect your Bitbucket account first.");
    }
    const email = connection.credential.email;
    if (email === undefined) {
      throw new HttpError(
        409,
        "git_connection_unreadable",
        "Your saved connection can't be used anymore. Disconnect it and connect again.",
      );
    }

    let bundle: ReturnType<typeof buildProjectExport>;
    try {
      bundle = buildProjectExport({ projectName: project.name, blueprint: project.latestBlueprint });
    } catch (error) {
      throw exportErrorToHttp(error);
    }

    const repo = input.repo ?? bundle.slug;
    const historyId = await startExport({
      userId: user.id,
      projectId: parsedId.data,
      channel: "bitbucket",
      destination: `${input.workspace ?? connection.accountLogin}/${repo}`,
    });

    try {
      const result = await pushToBitbucket({
        credential: { token: connection.credential.token, email },
        repo,
        visibility: input.visibility,
        ...(input.workspace === undefined ? {} : { workspace: input.workspace }),
        description: (project.description ?? "").replace(/\s+/g, " ").trim(),
        files: bundle.files,
      });
      await completeExport(historyId, result.repoUrl || `${result.owner}/${result.repo}`);
      res.status(200).json({ success: true, result });
    } catch (error) {
      await failExport(historyId, error instanceof HttpError ? error.message : "Export failed unexpectedly.");
      throw error;
    }
  }),
);

export default router;
