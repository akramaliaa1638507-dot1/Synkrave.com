import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

import { assertEmailVerified } from "../../src/lib/emailVerification";

beforeAll(async () => {
  await resetTables();
});
beforeEach(async () => {
  await resetTables();
});
afterEach(() => {
  delete process.env.EMAIL_VERIFICATION_FROM;
});
afterAll(async () => {
  await resetTables();
});

describe("email confirmation before a free generation", () => {
  it("is off unless the date is set", async () => {
    const user = await seedUser();
    await expect(assertEmailVerified(user.id, "free")).resolves.toBeUndefined();
  });

  it("stops a new free account, not an older one or a paid one", async () => {
    const user = await seedUser();
    process.env.EMAIL_VERIFICATION_FROM = "2000-01-01";
    await expect(assertEmailVerified(user.id, "free")).rejects.toMatchObject({ code: "email_not_verified" });
    await expect(assertEmailVerified(user.id, "pro")).resolves.toBeUndefined();
    process.env.EMAIL_VERIFICATION_FROM = "2999-01-01";
    await expect(assertEmailVerified(user.id, "free")).resolves.toBeUndefined();
  });
});
