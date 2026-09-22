import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth";
import auth from "./auth";
import database from "./database";
import generate from "./generate";
import health from "./health";
import templates from "./templates";
import models from "./models";

const router = Router();

router.use(health);

router.use("/health/database", ...requireRole("admin"));
router.use(database);

router.use(auth);

router.use("/generate", requireAuth);
router.use(generate);

router.use("/models", requireAuth);
router.use(models);

router.use(templates);

export default router;
