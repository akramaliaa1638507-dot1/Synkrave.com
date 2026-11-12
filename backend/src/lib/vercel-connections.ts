import { eq } from "drizzle-orm";
import { db, publicVercelConnectionColumns, vercelConnections } from "../db";
import { HttpError } from "./http";
import { SecretBoxError, decryptSecret, encryptSecret } from "./secret-box";
import type { VercelAuth } from "./vercel-api";

/**
 * Database access for the saved Vercel connection (table vercel_connections).
 *
 * Only this file reads or writes the encrypted token. Everything that goes back to the browser
 * uses publicVercelConnectionColumns, which has no token column at all.
 *
 *   saveVercelConnection      connect or replace a person's Vercel connection
 *   getVercelConnection       the connection without its token, safe to return (or null)
 *   deleteVercelConnection    disconnect
 *   loadVercelCredential      the decrypted token, for the code that deploys a preview
 *   markVercelConnectionUsed  records a successful deploy (never throws)
 */

export interface PublicVercelConnection {
  id: string;
  accountLogin: string;
  teamId: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

/** Ties a stored value to one person and to Vercel. See secret-box.ts. */
function contextFor(userId: string): string {
  return `${userId}:vercel`;
}

export async function saveVercelConnection(
  userId: string,
  auth: VercelAuth,
  accountLogin: string,
): Promise<PublicVercelConnection> {
  const encryptedToken = encryptSecret(auth.token, contextFor(userId));
  const teamId = auth.teamId === undefined || auth.teamId === "" ? null : auth.teamId;

  const [row] = await db
    .insert(vercelConnections)
    .values({ userId, accountLogin, teamId, encryptedToken })
    .onConflictDoUpdate({
      target: [vercelConnections.userId],
      set: { accountLogin, teamId, encryptedToken, lastUsedAt: null, updatedAt: new Date() },
    })
    .returning(publicVercelConnectionColumns);

  return row as PublicVercelConnection;
}

export async function getVercelConnection(userId: string): Promise<PublicVercelConnection | null> {
  const [row] = await db
    .select(publicVercelConnectionColumns)
    .from(vercelConnections)
    .where(eq(vercelConnections.userId, userId));
  return row === undefined ? null : (row as PublicVercelConnection);
}

/** True when a connection existed and was removed. */
export async function deleteVercelConnection(userId: string): Promise<boolean> {
  const removed = await db
    .delete(vercelConnections)
    .where(eq(vercelConnections.userId, userId))
    .returning({ id: vercelConnections.id });
  return removed.length > 0;
}

/** Null when the person has not connected Vercel. */
export async function loadVercelCredential(
  userId: string,
): Promise<{ auth: VercelAuth; accountLogin: string } | null> {
  const [row] = await db
    .select({
      encryptedToken: vercelConnections.encryptedToken,
      accountLogin: vercelConnections.accountLogin,
      teamId: vercelConnections.teamId,
    })
    .from(vercelConnections)
    .where(eq(vercelConnections.userId, userId));
  if (row === undefined) {
    return null;
  }

  try {
    const token = decryptSecret(row.encryptedToken, contextFor(userId));
    if (token === "") {
      throw new SecretBoxError();
    }
    const auth: VercelAuth = row.teamId ? { token, teamId: row.teamId } : { token };
    return { auth, accountLogin: row.accountLogin };
  } catch (error) {
    if (error instanceof SecretBoxError) {
      throw new HttpError(
        409,
        "vercel_connection_unreadable",
        "Your saved Vercel connection can't be used anymore. Disconnect it and connect again.",
      );
    }
    throw error;
  }
}

/** Best effort. A problem writing this timestamp must never hide a successful deploy. */
export async function markVercelConnectionUsed(userId: string): Promise<void> {
  try {
    await db.update(vercelConnections).set({ lastUsedAt: new Date() }).where(eq(vercelConnections.userId, userId));
  } catch {
    // Deliberately ignored. See the note above.
  }
}
