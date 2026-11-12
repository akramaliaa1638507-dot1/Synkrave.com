import { and, asc, eq } from "drizzle-orm";
import { db, gitConnections, publicGitConnectionColumns, type GitProvider } from "../db";
import { parseCredential, serializeCredential, type GitCredential } from "./git-providers";
import { HttpError } from "./http";
import { SecretBoxError, decryptSecret, encryptSecret } from "./secret-box";

/**
 * Database access for saved GitHub / Bitbucket connections (table git_connections).
 *
 * Only this file reads or writes the encrypted token. Everything that goes back to the
 * browser uses publicGitConnectionColumns, which has no token column at all.
 *
 *   saveGitConnection    connect or replace a person's connection to one provider
 *   listGitConnections   the person's connections, safe to return
 *   deleteGitConnection  disconnect
 *   loadGitCredential    the decrypted token, for the code that pushes to a repository
 */

export interface PublicGitConnection {
  id: string;
  provider: GitProvider;
  accountLogin: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

/** Ties a stored value to one person and one provider. See secret-box.ts. */
function contextFor(userId: string, provider: GitProvider): string {
  return `${userId}:${provider}`;
}

export async function saveGitConnection(
  userId: string,
  provider: GitProvider,
  credential: GitCredential,
  accountLogin: string,
): Promise<PublicGitConnection> {
  const encryptedToken = encryptSecret(serializeCredential(credential), contextFor(userId, provider));

  const [row] = await db
    .insert(gitConnections)
    .values({ userId, provider, accountLogin, encryptedToken })
    .onConflictDoUpdate({
      target: [gitConnections.userId, gitConnections.provider],
      set: { accountLogin, encryptedToken, lastUsedAt: null, updatedAt: new Date() },
    })
    .returning(publicGitConnectionColumns);

  return row as PublicGitConnection;
}

export async function listGitConnections(userId: string): Promise<PublicGitConnection[]> {
  const rows = await db
    .select(publicGitConnectionColumns)
    .from(gitConnections)
    .where(eq(gitConnections.userId, userId))
    .orderBy(asc(gitConnections.provider));
  return rows as PublicGitConnection[];
}

/** True when a connection existed and was removed. */
export async function deleteGitConnection(userId: string, provider: GitProvider): Promise<boolean> {
  const removed = await db
    .delete(gitConnections)
    .where(and(eq(gitConnections.userId, userId), eq(gitConnections.provider, provider)))
    .returning({ id: gitConnections.id });
  return removed.length > 0;
}

/** Null when the person has not connected this provider. */
export async function loadGitCredential(
  userId: string,
  provider: GitProvider,
): Promise<{ credential: GitCredential; accountLogin: string } | null> {
  const [row] = await db
    .select({ encryptedToken: gitConnections.encryptedToken, accountLogin: gitConnections.accountLogin })
    .from(gitConnections)
    .where(and(eq(gitConnections.userId, userId), eq(gitConnections.provider, provider)));
  if (row === undefined) {
    return null;
  }

  try {
    const credential = parseCredential(decryptSecret(row.encryptedToken, contextFor(userId, provider)));
    return { credential, accountLogin: row.accountLogin };
  } catch (error) {
    if (error instanceof SecretBoxError) {
      throw new HttpError(
        409,
        "git_connection_unreadable",
        "Your saved connection can't be used anymore. Disconnect it and connect again.",
      );
    }
    throw error;
  }
}
