/**
 * What /api/auth/* returns, written by hand from backend/src/routes/auth.ts (serializeUser) and
 * backend/src/config/plans.ts. Keep in step with them. Nothing here is validated at run time yet.
 */
export type Tier = "free" | "starter" | "pro" | "elite" | "enterprise";
export type Role = "user" | "admin";

/** "low" is 10% or less of the monthly allowance left, "exhausted" is nothing left. Server decides. */
export type CreditLevel = "ok" | "low" | "exhausted";

export interface PublicPlan {
  tier: Tier;
  name: string;
  description: string;
  priceUsdMonthly: number;
  priceUsdYearly: number | null;
  limit: { kind: "lifetime" | "monthly"; runs: number };
  /** Model names this plan can use. Sent by GET /api/billing/plans only. */
  models?: string[];
}

export interface Credits {
  remaining: number;
  allotment: number;
  level: CreditLevel;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: Role;
  tier: Tier;
  emailVerifiedAt: string | null;
  createdAt: string;
  plan: PublicPlan;
  /** null on the free plan, which has no wallet. */
  credits: Credits | null;
  endsAt?: string | null;
}

export interface MeResponse {
  user: AuthUser;
}

/** Login and register. In cookie mode (the web app) there is no token in the body. */
export interface AuthResponse {
  expiresAt: string;
  user: AuthUser;
}
