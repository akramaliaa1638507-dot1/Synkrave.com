import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import admin from "./admin";
import auth from "./auth";
import billing from "./billing";
import database from "./database";
import generate from "./generate";
import health from "./health";
import models from "./model";
import passwordReset from "./passwordReset";
import templates from "./templates";

/**
 * Route map.
 *
 *   public   GET  /api/health
 *            POST /api/auth/register, /api/auth/login, /api/auth/google
 *            POST /api/auth/forgot-password, /api/auth/reset-password
 *            GET  /api/billing/plans
 *   signed in  everything else, including /api/generate, /api/templates, /api/models,
 *              POST /api/billing/checkout
 *   admin    GET  /api/health/database
 *            GET  /api/admin/users, PATCH /api/admin/users/:id
 *            GET  /api/admin/feedback, PATCH /api/admin/feedback/:id
 *
 * There is no ambient auth middleware here or in app.ts — every non-public route applies
 * requireAuth itself (see the route file). Mounting a router below does not imply it's
 * protected; check the file.
 *
 * /api/generate dispatches by model (src/config/models.ts), rejects a coming_soon model
 * before calling any provider, and enforces plan/tier limits via assertWithinPlanLimit
 * and failStalePendingRuns (src/lib/generationQuota.ts) before calling the provider.
 */

const router = Router();

router.use(health);

router.use("/health/database", ...requireRole("admin"));
router.use(database);

router.use("/admin", ...requireRole("admin"));
router.use("/admin", admin);

router.use(billing);

router.use(auth);
router.use(passwordReset);

router.use("/generate", requireAuth);
router.use(generate);

router.use(models);
router.use(templates);

export default router;
