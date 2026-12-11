import { Router } from "express";
import { toPublicPlan } from "../config/plans";
import { TEMPLATE_CATEGORIES, TEMPLATE_DOMAINS, listPublicTemplates } from "../config/templates";
import { asyncHandler } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 *   GET /api/templates   the catalog for the signed-in user
 *
 * `categories` are the three blueprint kinds (website, automation, agent). `domains` are the
 * industry labels, kept until the client moves fully to categories.
 * `locked` is computed here from the user's tier in the database. The client only draws it.
 * The seed prompts stay on the server.
 */

const router = Router();

router.get(
  "/templates",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      plan: toPublicPlan(user.tier),
      categories: TEMPLATE_CATEGORIES,
      domains: TEMPLATE_DOMAINS,
      templates: listPublicTemplates(user.tier),
    });
  }),
);

export default router;
