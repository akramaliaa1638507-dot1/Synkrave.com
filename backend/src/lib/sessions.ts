import { createHash, randomBytes } from "node:crypto";
import { db, publicUserColumns, sessions, users, type PublicUser } from "../db";
import { and, desc, eq, gt, isNull, notInArray, or, sql } from "drizzle-orm";
import { getEnv } from "../config/env";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_ACTIVE_SESSIONS_PER_USER = 10;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuthContext {
  sessionId: string;
  user: PublicUser;
}

export interface SessionMeta {
  userAgent: string | null;
  ipAddress: string | null;
}

export interface CreatedSession {
  token: string;
  expiresAt: Date;
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function extractBearerToken(header: string | undefined): string | undefined {
  if (header === undefined || header.length > 200) {
    return undefined;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1];
}

function clip(value: string | null, max: number): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, max);
}

/**
 * Best-effort cleanup: removes expired/long-revoked sessions for a user and caps them at
 * MAX_ACTIVE_SESSIONS_PER_USER. Failures here are logged, not thrown — a prune failure
 * should never block login or any other caller, but it also should not vanish silently,
 * since a run of failures here means the session cap and cleanup have quietly stopped
 * working with nothing in the logs to show it.
 */
async function pruneSessions(userId: string): Promise<void> {
  try {
    await db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          or(
            sql`${sessions.expiresAt} < now()`,
            sql`${sessions.revokedAt} < now() - interval '30 days'`,
          ),
        ),
      );

    const newest = db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.createdAt))
      .limit(MAX_ACTIVE_SESSIONS_PER_USER);

    await db.delete(sessions).where(and(eq(sessions.userId, userId), notInArray(sessions.id, newest)));
  } catch (error) {
    console.error("[sessions] pruneSessions failed", { userId, error });
  }
}

/**
 * Creates a session row and returns a bearer token for it.
 *
 * The insert is NOT wrapped in a try/catch that swallows failure: if the insert throws,
 * this function throws too, and the caller (login/register route) should surface that as
 * a real error to the client. Previously this caught and discarded insert errors while
 * still returning a token/expiry pair — meaning a failed insert silently handed back a
 * token for a session that was never written to the database, and the client would be
 * bounced back to "please sign in" on their very next request with zero error trail to
 * explain why. Do not reintroduce a blanket try/catch around the insert.
 */
export async function createSession(userId: string, meta: SessionMeta): Promise<CreatedSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + getEnv().SESSION_TTL_DAYS * DAY_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash: hashSessionToken(token),
    userAgent: clip(meta.userAgent, 512),
    ipAddress: clip(meta.ipAddress, 64),
    expiresAt,
  });

  // Fire-and-forget, but logged on failure — pruning old sessions should never block a
  // successful login, but a failure here should still be visible somewhere.
  pruneSessions(userId).catch((error) => {
    console.error("[sessions] post-login pruneSessions failed", { userId, error });
  });

  return { token, expiresAt };
}

/**
 * Looks up the session for a bearer token, if any. Role and tier on the returned user
 * come straight from the `users` table via this query's join, on every call — never
 * cached, never trusted from a client-held value.
 *
 * A DB error here is logged and then treated the same as "no session found" (returns
 * undefined), which is deliberate: from the caller's side, a broken database and an
 * invalid/expired token both mean "cannot authenticate this request," and failing closed
 * is correct either way. The logging is what's new — previously this distinction was
 * invisible in the logs, so a real outage looked identical to routine expired-token
 * traffic with nothing to tell them apart.
 */
export async function findActiveSession(token: string): Promise<AuthContext | undefined> {
  if (!isWellFormedToken(token)) {
    return undefined;
  }

  try {
    const [row] = await db
      .select({
        sessionId: sessions.id,
        lastUsedAt: sessions.lastUsedAt,
        ...publicUserColumns,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, hashSessionToken(token)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
          isNull(users.disabledAt),
        ),
      )
      .limit(1);

    if (row === undefined) {
      return undefined;
    }

    const { sessionId, lastUsedAt, ...user } = row;

    if (Date.now() - lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await db.update(sessions).set({ lastUsedAt: new Date() }).where(eq(sessions.id, sessionId));
    }

    return { sessionId, user };
  } catch (error) {
    console.error("[sessions] findActiveSession query failed", { error });
    return undefined;
  }
}

export async function revokeSession(sessionId: string): Promise<void> {
  try {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  } catch (error) {
    console.error("[sessions] revokeSession failed", { sessionId, error });
  }
}

export async function revokeAllSessions(userId: string): Promise<void> {
  try {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  } catch (error) {
    console.error("[sessions] revokeAllSessions failed", { userId, error });
  }
      }
