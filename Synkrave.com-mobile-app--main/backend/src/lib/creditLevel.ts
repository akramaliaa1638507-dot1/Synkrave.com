/**
 * How low is a paid wallet? The rule lives here, in one pure function, so it is written once and
 * covered by tests. routes/auth.ts sends the result to the app, which uses it to decide what to
 * show:
 *   "ok"         plenty left, nothing to show
 *   "low"        10% or less of the monthly allowance left (90% used): the app shows a warning
 *   "exhausted"  nothing left: the app shows the Upgrade button again
 */
export type CreditLevel = "ok" | "low" | "exhausted";

/** The warning starts when this share of the monthly allowance (or less) is left. */
export const LOW_CREDITS_FRACTION = 0.1;

export function computeCreditLevel(remaining: number, allotment: number): CreditLevel {
  if (remaining <= 0) return "exhausted";
  if (allotment > 0 && remaining <= allotment * LOW_CREDITS_FRACTION) return "low";
  return "ok";
}
