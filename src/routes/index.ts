import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import auth from "./auth";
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
 *   signed in  everything else, including /api/generate, /api/templates, /api/models
 *   admin    GET  /api/health/database
 *
 * There is no ambient auth middleware here or in app.ts — every non-public route applies
 * requireAuth itself (see the route file). Mounting a router below does not imply it's
 * protected; check the file.
 *
 * /api/generate now dispatches by model (src/config/models.ts) and rejects a coming_soon
 * model before calling any provider, but it still only requires a session — it does NOT yet
 * check whether the caller's plan/tier unlocks the requested template and does NOT enforce
 * the free/starter/growth run limits. Until that lands, every signed-in account can call it
 * without a limit, so do not point ANTHROPIC_API_KEY at a paid production key just yet.
 */

const router = Router();

router.use(health);

router.use("/health/database", ...requireRole("admin"));
router.use(database);

router.use(auth);
router.use(passwordReset);

router.use("/generate", requireAuth);
router.use(generate);

router.use(models);
router.use(templates);

export default router;
