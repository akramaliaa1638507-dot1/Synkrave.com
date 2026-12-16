import { eq } from "drizzle-orm";
import { db, users } from "../db";
import { getPlan } from "../config/plans";
import type { MembershipTier } from "../db";
import { HttpError } from "./http";

/**
 * Review R2-2. EMAIL_VERIFICATION_FROM (an ISO date) switches the rule on: free accounts created on or
 * after that date must confirm their email before they can generate. Unset or unreadable means off.
 * Older accounts are never asked. Leave it unset until web and mobile have the code screen.
 */
export function verificationRequiredFrom(env: NodeJS.ProcessEnv = process.env): Date | null {
  const raw = (env.EMAIL_VERIFICATION_FROM ?? "").trim();
  if (raw === "") return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function assertEmailVerified(userId: string, tier: MembershipTier): Promise<void> {
  const from = verificationRequiredFrom();
  // Paid plans (monthly credits) have already paid, so they are never stopped here.
  if (from === null || getPlan(tier).limit.kind === "monthly") return;

  const [row] = await db
    .select({ createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (row !== undefined && row.emailVerifiedAt === null && row.createdAt >= from) {
    throw new HttpError(403, "email_not_verified", "Confirm your email first. We can send you a 6-digit code.");
  }
}
