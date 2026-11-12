/** Same minimum the Expo app uses. The server has the final say and explains what is missing. */
export const MIN_PASSWORD_LENGTH = 10;

/** The backend allows up to 128 characters. */
export const MAX_PASSWORD_LENGTH = 128;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A quick check before sending. The server validates again. */
export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}
