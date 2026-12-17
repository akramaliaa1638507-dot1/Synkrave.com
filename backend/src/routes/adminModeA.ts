import { sql } from "drizzle-orm";
import { Router } from "express";
import { MODE_A_TABLES, buildModeAStatus } from "../codegen/mode-a-status";
import { db } from "../db";
import { asyncHandler } from "../lib/http";
import { getAuth } from "../middleware/auth";

/**
 * Admin: is Mode A set up correctly on THIS deployment? Mounted behind requireRole("admin") in
 * src/routes/index.ts (like adminBuildCosts), so only admins can read it.
 *
 *   GET /admin/mode-a-status
 *
 * Why it exists: every Mode A route answers the same plain 404 "Route not found." when the switch is off,
 * when the person is not on the allowlist, or when the server runs old code, so a tester cannot tell which
 * one is wrong. This route says it. It returns only yes/no answers and counts: never a key, an email list
 * or any secret. Read-only.
 */

const router = Router();

router.get(
  "/mode-a-status",
  asyncHandler(async (req, res) => {
    const { user } = getAuth(req);
    const found = await db.execute(
      sql`select
            to_regclass('public.build_specs') is not null as build_specs,
            to_regclass('public.build_jobs') is not null as build_jobs,
            to_regclass('public.build_edits') is not null as build_edits,
            to_regclass('public.build_charges') is not null as build_charges`,
    );
    const rows: Array<Record<string, unknown>> = Array.isArray(found)
      ? found
      : ((found as { rows?: Array<Record<string, unknown>> }).rows ?? []);
    const row = rows[0] ?? {};
    const tablesPresent = MODE_A_TABLES.filter((name) => row[name] === true);
    res.json(buildModeAStatus({ env: process.env, user: { id: user.id, email: user.email }, tablesPresent }));
  }),
);

export default router;
