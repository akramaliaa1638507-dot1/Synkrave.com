/**
 * What to do when someone signs in with Google and an account with the same email already exists
 * (review round 2, finding R2-1).
 *
 * The danger: a password account can be made with anybody's email without proving the email is theirs (sign-up
 * does not verify it). If the real owner later signs in with Google, Google proves the email is theirs and the
 * accounts are joined. Without a safeguard, the password the first person chose would still work, so that person
 * would keep full access to the real owner's account ("pre-account takeover").
 *
 * An account counts as proven only if its email_verified_at is set, which happens after a Google sign-in or after
 * a finished password reset (a code sent to that email). Rule:
 *   - email proven earlier: join the accounts as before, the password stays.
 *   - email never proven: the password was set by someone who never showed they own the email. Remove it, end every
 *     session that exists, then join. The real owner can set a new password with "Forgot password" at any time.
 */
export interface GoogleLinkPlan {
  /** Remove the password and the lock counters. */
  clearPassword: boolean;
  /** End all existing sessions of the account (the new Google session is made after this). */
  revokeSessions: boolean;
  /** The value to store as email_verified_at. */
  emailVerifiedAt: Date;
}

export function planGoogleLink(existing: { emailVerifiedAt: Date | null }, now: Date = new Date()): GoogleLinkPlan {
  const proven = existing.emailVerifiedAt !== null;
  return {
    clearPassword: !proven,
    revokeSessions: !proven,
    emailVerifiedAt: existing.emailVerifiedAt ?? now,
  };
}
