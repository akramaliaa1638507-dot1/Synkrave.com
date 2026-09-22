import { createHash, randomBytes } from "node:crypto";
import { db, publicUserColumns, sessions, users, type PublicUser } from "@workspace/db";
import { and, desc, eq, gt, isNull, notInArray, or, sql } from "drizzle-orm";
import { getEnv } from "../config/env";

/**
 * Session handling.
 *
 * A session token is 32 random bytes (base64url, 43 characters). The database stores only
 * its SHA-256 hash, so a leaked database does not leak usable tokens. The client sends the
 * token as `Authorization: Bearer <token>`.
 *
 * Every request re-reads the user from the database, so a role change, a disabled account
 * or a revoked session takes effect immediately.
 */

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

/** Reads `Authorization: Bearer <token>`. Returns undefined for anything else. */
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

async function pruneSessions(userId: string): Promise<void> {
  // Remove sessions that expired or were revoked more than 30 days ago.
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

  // Keep only the newest sessions so one account cannot grow the table without limit.
  const newest = db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId))
    .orderBy(desc(sessions.createdAt))
    .limit(MAX_ACTIVE_SESSIONS_PER_USER);

  await db.delete(sessions).where(and(eq(sessions.userId, userId), notInArray(sessions.id, newest)));
}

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

  await pruneSessions(userId);
  return { token, expiresAt };
}

/**
 * Returns the signed-in user for a token, or undefined when the token is malformed, unknown,
 * expired, revoked, or belongs to a disabled account.
 */
export async function findActiveSession(token: string): Promise<AuthContext | undefined> {
  if (!isWellFormedToken(token)) {
    return undefined;
  }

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
}

export async function revokeSession(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}
