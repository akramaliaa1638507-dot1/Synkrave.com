import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import admin from "./admin";
import adminBuildCosts from "./adminBuildCosts";
import adminModeA from "./adminModeA";
import adminFailures from "./adminFailures";
import adminStats from "./adminStats";
import auth from "./auth";
import passkeyRoutes from "./passkeys";
import build from "./build";
import buildEdits from "./buildEdits";
import buildExport from "./buildExport";
import buildList from "./buildList";
import buildPricing from "./buildPricing";
import billing from "./billing";
import cron from "./cron";
import database from "./database";
import detectKind from "./detectKind";
import emailVerify from "./emailVerify";
import feedback from "./feedback";
import generate from "./generate";
import generateAsync from "./generateAsync";
import gitConnections from "./gitConnections";
import helperChat from "./helper-chat";
import readImages from "./readImages";
import transcribe from "./transcribe";
import projectCheck from "./projectCheck";
import projectEdit from "./projectEdit";
import projectEditPreview from "./projectEditPreview";
import projectEditHistory from "./projectEditHistory";
import projectFix from "./projectFix";
import projectFixPreview from "./projectFixPreview";
import projectExport from "./projectExport";
import projectExportBitbucket from "./projectExportBitbucket";
import projectDeployVercel from "./projectDeployVercel";
import projectExportGithub from "./projectExportGithub";
import projects from "./projects";
import health from "./health";
import models from "./model";
import passwordReset from "./passwordReset";
import templates from "./templates";
import vercelConnections from "./vercel-connections";
import webhooks from "./webhooks";

/**
 * Route map.
 *
 *   public   GET  /api/health
 *            POST /api/auth/register, /api/auth/login, /api/auth/google
 *            POST /api/auth/forgot-password, /api/auth/reset-password
 *            POST /api/auth/passkey/login/options and /verify
 *            GET  /api/billing/plans
 *            POST /api/webhooks/paddle (signature-verified, not session-auth'd —
 *                 see routes/webhooks.ts and the raw-body exception in app.ts)
 *            GET  /api/cron/subscription-sweep (Vercel Cron, bearer CRON_SECRET, not
 *                 session-auth'd — see routes/cron.ts)
 *   signed in  everything else, including POST /api/auth/verify-email(/send), /api/generate, /api/templates, /api/models,
 *              POST /api/generate/start, GET /api/generate/:id/status (async, Inngest job),
 *              POST /api/generate/detect-kind (what a prompt looks like, no credit, no AI),
 *              POST /api/generate/read-images (paid plans: the AI reads up to 3 photos into text, costs credits),
 *              POST /api/billing/checkout, GET /api/projects/:id/export.zip,
 *              POST /api/projects/:id/edit, GET /api/projects/:id/edits,
 *              POST /api/projects/:id/edit/estimate, POST /api/projects/:id/edit/preview,
 *              POST /api/edit-proposals/:id/accept, POST /api/edit-proposals/:id/reject,
 *              GET /api/projects/:id/check, POST /api/projects/:id/fix,
 *              POST /api/projects/:id/fix/preview,
 *              POST /api/projects/:id/export/github, POST /api/projects/:id/export/bitbucket,
 *              POST /api/projects/:id/deploy/vercel, GET /api/projects/:id/deploy/vercel/:deploymentId,
 *              GET/PUT/DELETE /api/git/connections,
 *              GET/PUT/DELETE /api/vercel/connection,
 *              POST /api/feedback,
 *              Mode A (off by default, 404 unless switched on and allowlisted, see codegen/flags.ts):
 *              POST /api/build/route, POST /api/build/spec, GET /api/build/spec/:id,
 *              GET /api/build/builds, GET /api/build/pricing,
 *              GET /api/build/jobs/:id/export.zip, POST /api/build/jobs/:id/export/github,
 *              POST /api/build/jobs/:id/deploy/vercel, GET /api/build/jobs/:id/deploy/vercel/:deploymentId,
 *              POST/GET /api/build/jobs/:id/edits, POST /api/build/jobs/:id/edits/:editId/(accept|reject|undo),
 *              GET /api/helper-chat/status, POST /api/helper-chat (free helper chatbot, daily limit)
 *   admin    GET  /api/health/database
 *            GET  /api/admin/users, PATCH /api/admin/users/:id
 *            GET  /api/admin/feedback, PATCH /api/admin/feedback/:id
 *            GET  /api/admin/stats
 *            GET  /api/admin/failures
 *            GET  /api/admin/build-costs
 *
 * There is no ambient auth middleware here or in app.ts — every non-public route applies
 * requireAuth itself (see the route file). Mounting a router below does not imply it's
 * protected; check the file.
 *
 * /api/generate dispatches by model (src/config/models.ts), rejects a coming_soon model
 * before calling any provider, enforces plan/tier limits via assertWithinPlanLimit, and
 * spends tokens via consumeTokens for every paid tier (src/lib/generationQuota.ts,
 * src/lib/tokenWallet.ts) before calling the provider. failStalePendingRuns also refunds
 * any tokens a timed-out run had already drawn.
 *
 * /api/webhooks/paddle (via lib/billing-sync.ts) is the only place a subscriber's tier is
 * set and the only place tier_allotment token grants are minted, once per paid invoice.
 * routes/admin.ts never grants tokens on a tier edit and refuses tier edits for users with
 * an active subscription.
 */

const router = Router();

router.use(health);

router.use("/health/database", ...requireRole("admin"));
router.use(database);

router.use("/admin", ...requireRole("admin"));
router.use("/admin", admin);
router.use("/admin", adminStats);
router.use("/admin", adminFailures);
router.use("/admin", adminBuildCosts);
router.use("/admin", adminModeA);

router.use(billing);
router.use(webhooks);
router.use(cron);

router.use(auth);
router.use(passkeyRoutes);
router.use(passwordReset);
router.use(emailVerify);

router.use("/generate", requireAuth);
router.use(generate);
router.use(generateAsync);
router.use(detectKind);
router.use(readImages);
router.use(transcribe);
router.use(projects);
router.use(projectCheck);
router.use(projectEdit);
router.use(projectEditPreview);
router.use(projectEditHistory);
router.use(projectFix);
router.use(projectFixPreview);
router.use(projectExport);
router.use(projectExportBitbucket);
router.use(projectExportGithub);
router.use(projectDeployVercel);
router.use(gitConnections);
router.use(vercelConnections);
router.use(feedback);
router.use(helperChat);
router.use(build);
router.use(buildEdits);
router.use(buildExport);
router.use(buildList);
router.use(buildPricing);

router.use(models);
router.use(templates);

export default router;
