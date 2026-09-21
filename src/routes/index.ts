import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import auth from "./auth";
import database from "./database";
import generate from "./generate";
import health from "./health";
import templates from "./templates";

/**
 * Route map.
 *
 *   public   GET  /api/health
 *            POST /api/auth/register, /api/auth/login
 *   signed in  everything else, including /api/generate and /api/templates
 *   admin    GET  /api/health/database
 *
 * /api/generate only requires a session at this point. Template access, run limits and the
 * Claude call are added when the generate route is rewritten. Until then, every signed-in
 * account can call it without a limit, so do not point it at a paid API key in production.
 */

const router = Router();

router.use(health);

router.use("/health/database", ...requireRole("admin"));
router.use(database);

router.use(auth);

router.use("/generate", requireAuth);
router.use(generate);

router.use(templates);

export default router;
