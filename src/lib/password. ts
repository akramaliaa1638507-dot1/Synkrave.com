import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Password hashing and policy.
 *
 * Hashing uses scrypt from node:crypto, so there is no native dependency to break a
 * serverless build. Parameters (N=2^15, r=8, p=3) are one of the equivalent scrypt
 * configurations OWASP lists for password storage. Argon2id is OWASP's first choice;
 * switching later is possible because every stored hash carries its own algorithm and
 * parameters, and `needsRehash` upgrades hashes on the next successful login.
 *
 * Stored format: scrypt$N$r$p$salt$hash   (salt and hash are base64url)
 */

const CURRENT = { N: 2 ** 15, r: 8, p: 3 } as const;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const MAX_MEMORY_BYTES = 64 * 1024 * 1024;

const MIN_N = 2 ** 14;
const MAX_N = 2 ** 16;
const MAX_INPUT_CHARS = 1024;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

interface ParsedHash {
  params: ScryptParams;
  salt: Buffer;
  hash: Buffer;
}

function derive(password: string, salt: Buffer, params: ScryptParams, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      keyLength,
      { N: params.N, r: params.r, p: params.p, maxmem: MAX_MEMORY_BYTES },
      (error, key) => {
        if (error) {
          reject(error);
        } else {
          resolve(key);
        }
      },
    );
  });
}

function parseStoredHash(stored: string): ParsedHash | undefined {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return undefined;
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4] ?? "", "base64url");
  const hash = Buffer.from(parts[5] ?? "", "base64url");

  const validCost =
    Number.isInteger(N) &&
    N >= MIN_N &&
    N <= MAX_N &&
    (N & (N - 1)) === 0 &&
    Number.isInteger(r) &&
    r >= 1 &&
    r <= 16 &&
    Number.isInteger(p) &&
    p >= 1 &&
    p <= 8;

  if (!validCost || salt.length < 8 || hash.length < 16 || hash.length > 64) {
    return undefined;
  }

  return { params: { N, r, p }, salt, hash };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, CURRENT, KEY_LENGTH);
  return ["scrypt", CURRENT.N, CURRENT.r, CURRENT.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

/** Never throws. Any malformed input or stored value is simply "not a match". */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (password.length > MAX_INPUT_CHARS) {
    return false;
  }

  const parsed = parseStoredHash(stored);
  if (parsed === undefined) {
    return false;
  }

  try {
    const candidate = await derive(password, parsed.salt, parsed.params, parsed.hash.length);
    return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
  } catch {
    return false;
  }
}

/** True when the stored hash uses weaker or different parameters than the current ones. */
export function needsRehash(stored: string): boolean {
  const parsed = parseStoredHash(stored);
  if (parsed === undefined) {
    return true;
  }
  return (
    parsed.params.N !== CURRENT.N ||
    parsed.params.r !== CURRENT.r ||
    parsed.params.p !== CURRENT.p ||
    parsed.hash.length !== KEY_LENGTH
  );
}

let dummyHash: Promise<string> | undefined;

/**
 * Spends the same time as a real verification. Call it when the account does not exist
 * so response timing does not reveal which emails are registered.
 */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  await verifyPassword(password, await dummyHash);
}

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "1234567890",
  "0123456789",
  "0987654321",
  "1111111111",
  "0000000000",
  "1q2w3e4r5t",
  "1qaz2wsx3e",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "asdfghjkl1",
  "abcdefghij",
  "abcd123456",
  "password12",
  "password123",
  "password1234",
  "passw0rd123",
  "letmein1234",
  "welcome123",
  "welcome1234",
  "iloveyou12",
  "iloveyou123",
  "administrator",
  "admin12345",
  "changeme123",
  "football123",
  "superman123",
  "synkrave123",
  "synkrave1234",
]);

/** Returns a message for the person, or null when the password is acceptable. */
export function validatePasswordPolicy(
  password: string,
  context: { email: string; displayName?: string | undefined },
): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  }

  const lowered = password.toLowerCase();
  const localPart = context.email.split("@")[0] ?? "";

  if (lowered === context.email || (localPart.length >= 4 && lowered.includes(localPart))) {
    return "Your password must not contain your email address.";
  }
  if (context.displayName !== undefined && lowered === context.displayName.trim().toLowerCase()) {
    return "Your password must not be the same as your name.";
  }
  if (COMMON_PASSWORDS.has(lowered)) {
    return "That password is too common. Choose a different one.";
  }
  if (/^(.)\1+$/.test(password)) {
    return "Do not repeat a single character.";
  }
  return null;
}
