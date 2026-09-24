import { db, passwordResetOtps, sessions, users } from "@workspace/db";
import { Router } from "express";

const router = Router();

const CHECK_TIMEOUT_MS = 5000;

// Which deployment answered. Vercel sets this on every build.
const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;

router.get("/health", (_req, res) => {
  res.json({ status: "ok", commit });
});

/**
 * GET /api/health/ready: proves the database is reachable AND the tables sign-up needs exist.
 * /api/health only proves the function boots; it never touches Postgres, so it can say "ok"
 * while every sign-up hangs. Returns a short reason, never a connection string or SQL.
 */
router.get("/health/ready", async (_req, res) => {
  const timeout = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS).unref?.();
  });

  const check = async (): Promise<void> => {
    await db.select({ id: users.id }).from(users).limit(1);
    await db.select({ id: sessions.id }).from(sessions).limit(1);
    await db.select({ id: passwordResetOtps.id }).from(passwordResetOtps).limit(1);
  };

  try {
    await Promise.race([check(), timeout]);
    res.json({ status: "ok", database: "ok", commit });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    let reason = "query_failed";
    if (message.startsWith("DATABASE_URL is not set")) reason = "DATABASE_URL_missing";
    else if (message === "timeout") reason = "connection_timeout";
    else if (/does not exist/i.test(message) || (error as { cause?: { code?: string } })?.cause?.code === "42P01") {
      reason = "table_missing_run_migrations";
    }
    console.error("Readiness check failed", { reason, name: error instanceof Error ? error.name : typeof error });
    res.status(503).json({ status: "degraded", database: reason, commit });
  }
});

export default router;
