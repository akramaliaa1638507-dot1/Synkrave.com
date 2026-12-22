import { Router } from "express";
import { listPublicModels } from "../config/models";
import { getAuth } from "../middleware/auth";
import { asyncHandler } from "../lib/http";
import { requireAuth } from "../middleware/auth";

/**
 * GET /api/models — the model picker's only source of truth. The client draws whatever this
 * returns (id, label, status, recommended) and never hardcodes a model id or a "coming soon"
 * label itself.
 *
 * Gated behind requireAuth, same as /api/templates: there's no ambient auth middleware in this
 * app (see src/app.ts — routes are mounted with no global requireAuth), so every route enforces
 * it itself. An earlier version of this file left it off and called it "public" in a comment;
 * that was inconsistent with /api/templates and wrong. Fixed here rather than left for later,
 * since a route that's silently open is a worse failure mode than one that's silently closed.
 */

const router = Router();

router.get(
  "/models",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    res.setHeader("Cache-Control", "private, max-age=60");
    res.json({ models: listPublicModels(user.tier) });
  }),
);

export default router;
