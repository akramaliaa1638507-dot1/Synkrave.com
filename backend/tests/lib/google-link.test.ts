import { describe, expect, it } from "vitest";
import { planGoogleLink } from "../../src/lib/google-link";

/** Review round 2, finding R2-1: what happens to an existing password account when Google joins it. Pure. */

const NOW = new Date("2026-12-12T10:00:00Z");

describe("joining Google to an existing account", () => {
  it("removes the password and ends all sessions when the email was never proven", () => {
    // A password account made by anybody with anybody's email: sign-up does not verify the email.
    const plan = planGoogleLink({ emailVerifiedAt: null }, NOW);
    expect(plan.clearPassword).toBe(true);
    expect(plan.revokeSessions).toBe(true);
    expect(plan.emailVerifiedAt).toEqual(NOW);
  });

  it("keeps the password and the sessions when the email was proven before", () => {
    // Proven by an earlier Google sign-in or a finished password reset (a code sent to that email).
    const earlier = new Date("2026-11-01T08:00:00Z");
    const plan = planGoogleLink({ emailVerifiedAt: earlier }, NOW);
    expect(plan.clearPassword).toBe(false);
    expect(plan.revokeSessions).toBe(false);
    expect(plan.emailVerifiedAt).toEqual(earlier);
  });

  it("never lowers or loses an existing proof date", () => {
    const earlier = new Date("2026-10-01T00:00:00Z");
    expect(planGoogleLink({ emailVerifiedAt: earlier }, NOW).emailVerifiedAt).toEqual(earlier);
  });
});
