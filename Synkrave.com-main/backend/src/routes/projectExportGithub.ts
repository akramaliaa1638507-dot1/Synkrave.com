import { and, eq } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import { db, projects } from "../db";
import { exportErrorToHttp } from "../lib/export-http";
import { completeExport, failExport, startExport } from "../lib/export-history";
import { buildProjectExport } from "../lib/export-project";
import { loadGitCredential } from "../lib/git-connections";
import { pushToGitHub } from "../lib/github-push";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { assertSecretBoxConfigured } from "../lib/secret-box";
import { getAuth, requireAuth } from "../middleware/auth";
import { providerActionLimiter } from "../middleware/rateLimit";

/**
 * POST /api/projects/:projectId/export/github   { repo?, visibility? }
 *
 * Pushes the project's latest blueprint (the same files as the ZIP download) to the signed-in
 * person's GitHub account as one commit. Needs a saved GitHub connection (routes/gitConnections.ts).
 *
 *   repo         repository name. Default: the project's name as a slug, e.g. "acme-store".
 *   visibility   "private" (default) or "public". Only used when the repository is created.
 *
 * First export creates the repository. Exporting again to the same repository adds a new commit,
 * or does nothing when nothing changed. A repository that already exists but was not made by a
 * Synkrave export is refused (see lib/github-push.ts), so other projects are never touched.
 *
 * Every attempt is recorded in export_history (pending, then completed or failed).
 *
 * Response: { success: true, result: { repoUrl, owner, repo, branch, commitSha, created, unchanged } }
 *
 * Errors: 404 project_not_found, 409 github_not_connected / git_token_rejected / repository_in_use /
 * repository_changed / git_connection_unreadable, 422 nothing_to_export / git_permission_denied,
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
    .regex(/^[A-Za-z0-9._-]+$/, "Use only letters, digits, dots, dashes and underscores.")
    .refine((name) => name !== "." && name !== ".." && !name.toLowerCase().endsWith(".git"), "That name isn't allowed.")
    .optional(),
  visibility: z.enum(["private", "public"]).default("private"),
});

const router = Router();

router.post(
  "/projects/:projectId/export/github",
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

    const connection = await loadGitCredential(user.id, "github");
    if (connection === null) {
      throw new HttpError(409, "github_not_connected", "Connect your GitHub account first.");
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
      channel: "github",
      destination: `${connection.accountLogin}/${repo}`,
    });

    try {
      const result = await pushToGitHub({
        token: connection.credential.token,
        repo,
        visibility: input.visibility,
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
