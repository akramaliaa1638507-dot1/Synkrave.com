import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { send, startApp, type TestServer } from "../helpers/server";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// No real email is ever sent. The test reads the code out of the message that would have gone.
vi.mock("../../src/lib/mailer", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/mailer")>();
  return { ...original, sendEmail: vi.fn(async () => undefined) };
});

import { db, passwordResetOtps, sessions, users } from "../../src/db";
import { sendEmail } from "../../src/lib/mailer";
import { hashOtp } from "../../src/lib/otp";
import { hashPassword, verifyPassword } from "../../src/lib/password";
import { createSession } from "../../src/lib/sessions";

/**
 * Password reset by emailed code (src/routes/passwordReset.ts), through the real app.
 * Outside production the code uses a built-in development secret, so no OTP_SECRET is needed.
 */

const META = { userAgent: "vitest", ipAddress: "127.0.0.1" };
const MINUTE_MS = 60_000;
const OLD_PASSWORD = "old-password-correct-horse";
const NEW_PASSWORD = "brand-new-passphrase-42";
const GENERIC = "If an account exists for that email, a 6-digit code is on its way.";

let server: TestServer;

beforeAll(async () => {
  server = await startApp();
});

afterAll(async () => {
  await server.close();
});

beforeEach(async () => {
  await resetTables();
});

async function seedAccount(email = `person-${Math.random().toString(36).slice(2, 10)}@example.test`) {
  const user = await seedUser({ email, passwordHash: await hashPassword(OLD_PASSWORD) });
  return user;
}

/** Stores a code directly, so a test knows it without reading an email. */
async function seedOtp(
  userId: string,
  code: string,
  options: { createdMinutesAgo?: number; expiresInMinutes?: number; attempts?: number; consumed?: boolean } = {},
) {
  const now = Date.now();
  await db.insert(passwordResetOtps).values({
    userId,
    codeHash: hashOtp(userId, code),
    createdAt: new Date(now - (options.createdMinutesAgo ?? 0) * MINUTE_MS),
    expiresAt: new Date(now + (options.expiresInMinutes ?? 10) * MINUTE_MS),
    attempts: options.attempts ?? 0,
    consumedAt: options.consumed ? new Date() : null,
  });
}

const forgot = (email: string) =>
  send(server.baseUrl, "/api/auth/forgot-password", { method: "POST", body: { email } });

const reset = (body: object) =>
  send(server.baseUrl, "/api/auth/reset-password", { method: "POST", body });

async function otpRows(userId: string) {
  return db.select().from(passwordResetOtps).where(eq(passwordResetOtps.userId, userId));
}

beforeEach(() => {
  vi.mocked(sendEmail).mockClear();
});

describe("POST /api/auth/forgot-password", () => {
  it("answers the same way for an email with no account, and sends nothing", async () => {
    const res = await forgot("nobody@example.test");
    expect(res.status).toBe(200);
    expect(res.json.message).toBe(GENERIC);
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("emails a 6-digit code to a real account and stores only its hash", async () => {
    const user = await seedAccount();
    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(res.json.message).toBe(GENERIC);
    expect(sendEmail).toHaveBeenCalledTimes(1);

    const sent = vi.mocked(sendEmail).mock.calls[0][0];
    expect(sent.to).toBe(user.email);
    const code = /verification code is: (\d{6})/.exec(sent.text)?.[1];
    expect(code).toBeDefined();

    const [row] = await otpRows(user.id);
    expect(row.codeHash).toBe(hashOtp(user.id, code as string));
    expect(JSON.stringify(row)).not.toContain(code as string);
    expect(row.attempts).toBe(0);
    expect(row.consumedAt).toBeNull();
  });

  it("sends nothing for a disabled account but still answers the same way", async () => {
    const user = await seedAccount();
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, user.id));

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(res.json.message).toBe(GENERIC);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await otpRows(user.id)).toHaveLength(0);
  });

  it("allows one code per minute", async () => {
    const user = await seedAccount();
    await forgot(user.email);
    const second = await forgot(user.email);

    expect(second.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(await otpRows(user.id)).toHaveLength(1);
  });

  it("allows five codes per hour", async () => {
    const user = await seedAccount();
    for (let i = 0; i < 5; i += 1) {
      await seedOtp(user.id, "000000", { createdMinutesAgo: 30 + i, consumed: true });
    }

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await otpRows(user.id)).toHaveLength(5);
  });

  it("retires the earlier code when it issues a new one", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "111111", { createdMinutesAgo: 5 });

    await forgot(user.email);

    const rows = await otpRows(user.id);
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.consumedAt === null)).toHaveLength(1);
  });

  it("makes the earlier code unusable when the email cannot be sent", async () => {
    const user = await seedAccount();
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("provider down"));

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(res.json.message).toBe(GENERIC);
    const rows = await otpRows(user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].consumedAt).not.toBeNull();
  });

  it("rejects a malformed email with 400", async () => {
    const res = await forgot("not-an-email");
    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_request");
  });
});

describe("POST /api/auth/reset-password", () => {
  it("changes the password, signs out every device and clears the lock", async () => {
    const user = await seedAccount();
    await db.update(users).set({ failedLoginAttempts: 4, lockedUntil: new Date(Date.now() + 10 * MINUTE_MS) }).where(eq(users.id, user.id));
    await seedOtp(user.id, "123456");
    await createSession(user.id, META);
    await createSession(user.id, META);

    const res = await reset({ email: user.email, code: "123456", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(204);

    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(await verifyPassword(NEW_PASSWORD, after.passwordHash as string)).toBe(true);
    expect(await verifyPassword(OLD_PASSWORD, after.passwordHash as string)).toBe(false);
    expect(after.failedLoginAttempts).toBe(0);
    expect(after.lockedUntil).toBeNull();
    expect(after.emailVerifiedAt).not.toBeNull();

    const liveSessions = (await db.select().from(sessions).where(eq(sessions.userId, user.id))).filter(
      (row) => row.revokedAt === null,
    );
    expect(liveSessions).toHaveLength(0);

    const [otp] = await otpRows(user.id);
    expect(otp.consumedAt).not.toBeNull();
  });

  it("works only once", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "123456");

    const first = await reset({ email: user.email, code: "123456", newPassword: NEW_PASSWORD });
    const second = await reset({ email: user.email, code: "123456", newPassword: "another-fresh-passphrase-7" });

    expect(first.status).toBe(204);
    expect(second.status).toBe(400);
    expect(second.json.error.code).toBe("invalid_or_expired_code");
  });

  it("rejects a wrong code and counts the guess", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "123456");

    const res = await reset({ email: user.email, code: "654321", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_or_expired_code");
    const [otp] = await otpRows(user.id);
    expect(otp.attempts).toBe(1);
    expect(otp.consumedAt).toBeNull();

    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(await verifyPassword(OLD_PASSWORD, after.passwordHash as string)).toBe(true);
  });

  it("locks the code after 5 wrong guesses, even for the right code", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "123456");

    for (let i = 0; i < 5; i += 1) {
      const wrong = await reset({ email: user.email, code: "000000", newPassword: NEW_PASSWORD });
      expect(wrong.status).toBe(400);
    }
    const right = await reset({ email: user.email, code: "123456", newPassword: NEW_PASSWORD });

    expect(right.status).toBe(400);
    expect(right.json.error.code).toBe("invalid_or_expired_code");
  });

  it("rejects an expired code", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "123456", { createdMinutesAgo: 20, expiresInMinutes: -10 });

    const res = await reset({ email: user.email, code: "123456", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("invalid_or_expired_code");
  });

  it("gives the same error for an unknown email and for a disabled account", async () => {
    const unknown = await reset({ email: "nobody@example.test", code: "123456", newPassword: NEW_PASSWORD });

    const disabled = await seedAccount();
    await seedOtp(disabled.id, "123456");
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, disabled.id));
    const blocked = await reset({ email: disabled.email, code: "123456", newPassword: NEW_PASSWORD });

    for (const res of [unknown, blocked]) {
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBe("invalid_or_expired_code");
    }
  });

  it("refuses a weak password without using up the code", async () => {
    const user = await seedAccount();
    await seedOtp(user.id, "123456");

    const res = await reset({ email: user.email, code: "123456", newPassword: "short" });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("weak_password");
    const [otp] = await otpRows(user.id);
    expect(otp.attempts).toBe(0);
    expect(otp.consumedAt).toBeNull();
  });

  it("refuses a password that contains the email name", async () => {
    const user = await seedAccount("zainab.malik@example.test");
    await seedOtp(user.id, "123456");

    const res = await reset({ email: user.email, code: "123456", newPassword: "zainab.malik-2026!" });

    expect(res.status).toBe(400);
    expect(res.json.error.code).toBe("weak_password");
  });

  it("rejects a code that is not exactly 6 digits, and unknown fields", async () => {
    const user = await seedAccount();
    for (const code of ["12345", "1234567", "12a456", ""]) {
      const res = await reset({ email: user.email, code, newPassword: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.json.error.code).toBe("invalid_request");
    }
    const extra = await reset({ email: user.email, code: "123456", newPassword: NEW_PASSWORD, admin: true });
    expect(extra.status).toBe(400);
  });

  it("only accepts a code for the account it was issued to", async () => {
    const owner = await seedAccount();
    const other = await seedAccount();
    await seedOtp(owner.id, "123456");

    const res = await reset({ email: other.email, code: "123456", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(400);
    const [ownerOtp] = await otpRows(owner.id);
    expect(ownerOtp.consumedAt).toBeNull();
  });
});
