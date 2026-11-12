import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { ENV, getEnv } from "../config/env";
import { HttpError } from "./http";

/**
 * Encrypts small secrets (GitHub / Bitbucket access tokens) before they go into the database.
 *
 *   encryptSecret(token, context)  -> "v1.<iv>.<tag>.<ciphertext>"  (what gets stored)
 *   decryptSecret(stored, context) -> the token
 *
 * AES-256-GCM, a fresh random IV for every value, and the key derived (HKDF-SHA256) from
 * GIT_TOKEN_SECRET. `context` is bound into the ciphertext as authenticated data. Use
 * `${userId}:${provider}`: a stored value copied onto another person's row, or another
 * provider's, then fails to decrypt instead of quietly working.
 *
 * A leaked database dump alone cannot reveal tokens. The secret lives only in the server's
 * environment. Rotating the secret makes every saved token unreadable (people reconnect).
 */

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const HKDF_SALT = "synkrave.secret-box.v1";
const HKDF_INFO = "git-token-encryption";

/** Only ever used outside production, so local development works without extra setup. */
const DEV_FALLBACK_SECRET = "synkrave-dev-only-git-token-secret-never-use-in-production";

/** The stored value is damaged, was made with a different secret, or belongs to another row. */
export class SecretBoxError extends Error {
  constructor() {
    super("Stored secret could not be decrypted.");
    this.name = "SecretBoxError";
  }
}

function key(): Buffer {
  const configured = getEnv().GIT_TOKEN_SECRET;
  if (configured === undefined && ENV.isProd) {
    throw new HttpError(
      503,
      "git_connections_unavailable",
      "Connecting GitHub and Bitbucket is temporarily unavailable. Please contact support.",
    );
  }
  const material = configured ?? DEV_FALLBACK_SECRET;
  return Buffer.from(hkdfSync("sha256", material, HKDF_SALT, HKDF_INFO, KEY_BYTES));
}

/** Throws a 503 in production when GIT_TOKEN_SECRET is missing. Call it before touching the database. */
export function assertSecretBoxConfigured(): void {
  key();
}

export function encryptSecret(plaintext: string, context: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(stored: string, context: string): string {
  const parts = stored.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new SecretBoxError();
  }

  try {
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
      throw new SecretBoxError();
    }

    const decipher = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch (error) {
    // A missing secret in production is a configuration problem, not a damaged value.
    if (error instanceof HttpError) {
      throw error;
    }
    throw new SecretBoxError();
  }
}
