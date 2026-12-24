/**
 * Mode A ("build working code") switch. MODE_A_ENABLED (1, true, yes or on) turns it on for every
 * signed-in person. Each build needs credits (charging-flag.ts), so free accounts with none are stopped.
 * Read on every call so a test can switch it.
 */
const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

export interface ModeAUser {
  readonly id: string;
  readonly email: string;
}

export function isModeAEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return TRUE_VALUES.has((env.MODE_A_ENABLED ?? "").trim().toLowerCase());
}

/** Everyone signed in may use Mode A while it is on. The credit check decides who can actually build. */
export function isModeAAllowedFor(_user: ModeAUser, env: NodeJS.ProcessEnv = process.env): boolean {
  return isModeAEnabled(env);
}
