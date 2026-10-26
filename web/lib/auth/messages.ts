import { ApiError } from "@/lib/api/client";

/** What a form shows after a failed sign-in, sign-up or password reset. */
export interface FormProblem {
  /** A message above the fields. */
  banner: string | null;
  /** A message under the email field. */
  email: string | null;
  /** A message under the password field. */
  password: string | null;
  /**
   * Mark fields as invalid without text under them. On sign-in it marks email and password
   * (wrong credentials). On the reset form it marks the code field.
   */
  flagFields: boolean;
}

export const NO_PROBLEM: FormProblem = { banner: null, email: null, password: null, flagFields: false };

function waitText(seconds: number | undefined): string {
  if (seconds === undefined) return "Try again in a few minutes.";
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
}

/**
 * Turns an API failure into words for the person. Codes come from backend/src/routes/auth.ts and
 * passwordReset.ts: invalid_credentials (401), account_locked (429), email_taken (409),
 * weak_password (400), invalid_or_expired_code (400), email_not_configured (503).
 * "rate_limited" (429) comes from the rate limiter added in Phase 1.
 *
 * A 503 or a network failure is a connection problem, never "wrong password" and never "signed out".
 * The message for wrong credentials is the same for an unknown email and a wrong password, so it
 * does not reveal which accounts exist.
 */
export function describeAuthError(error: unknown): FormProblem {
  if (!(error instanceof ApiError)) {
    return { ...NO_PROBLEM, banner: "Something went wrong. Try again." };
  }

  // The server says in plain words that email is not set up. That is not a connection problem.
  if (error.code === "email_not_configured") {
    return { ...NO_PROBLEM, banner: error.message };
  }

  if (error.status === 0 || error.status >= 500) {
    return { ...NO_PROBLEM, banner: "Can't reach Synkrave right now. Try again in a moment." };
  }

  switch (error.code) {
    case "invalid_credentials":
      return { ...NO_PROBLEM, banner: "Email or password is incorrect.", flagFields: true };

    case "account_locked":
    case "rate_limited":
      return { ...NO_PROBLEM, banner: `Too many attempts. ${waitText(error.retryAfterSeconds)}` };

    case "email_taken":
      return { ...NO_PROBLEM, email: "An account with this email already exists." };

    case "weak_password":
      // The server's own message says what is missing from the password.
      return { ...NO_PROBLEM, password: error.message };

    case "invalid_or_expired_code":
      return { ...NO_PROBLEM, banner: error.message, flagFields: true };

    case "invalid_request": {
      const paths = (error.details ?? []).map((detail) => detail.path);
      if (paths.includes("email")) return { ...NO_PROBLEM, email: "Enter a valid email address." };
      if (paths.includes("code")) return { ...NO_PROBLEM, banner: "Enter the 6-digit code.", flagFields: true };
      if (paths.includes("password") || paths.includes("newPassword")) {
        return { ...NO_PROBLEM, password: "Check your password." };
      }
      return { ...NO_PROBLEM, banner: "Check your details and try again." };
    }

    default:
      if (error.status === 429) {
        return { ...NO_PROBLEM, banner: `Too many attempts. ${waitText(error.retryAfterSeconds)}` };
      }
      return { ...NO_PROBLEM, banner: error.message };
  }
}
