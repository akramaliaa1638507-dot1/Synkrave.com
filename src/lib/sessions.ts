import { createHash, randomBytes } from "node:crypto";
import { db, publicUserColumns, sessions, users, type PublicUser } from "@workspace/db";
import { and, desc, eq, gt, isNull, notInArray, or, sql } from "drizzle-orm";
import { getEnv } from "../config/env";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}\$/;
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
  const match = /^Bearer\s+(\S+)\$/i.exec(header);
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
  } catch {
  }
}

export async function createSession(userId: string, meta: SessionMeta): Promise<CreatedSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + getEnv().SESSION_TTL_DAYS * DAY_MS);

  try {
    await db.insert(sessions).values({
      userId,
      tokenHash: hashSessionToken(token),
      userAgent: clip(meta.userAgent, 512),
      ipAddress: clip(meta.ipAddress, 64),
      expiresAt,
    });
    await pruneSessions(userId);
  } catch (error) {
  }

  return { token, expiresAt };
}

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
    return undefined;
  }
}

export async function revokeSession(sessionId: string): Promise<void> {
  try {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  } catch {
  }
}

export async function revokeAllSessions(userId: string): Promise<void> {
  try {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  } catch {
  }
}
