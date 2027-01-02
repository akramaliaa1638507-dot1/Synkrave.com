import { Router, type Request, type RequestHandler, type Response } from "express";
import { creditsForMicroUsd } from "../codegen/build-pricing";
import { pricingFor } from "../codegen/charge-store";
import { MODELS, modelAllowedFor } from "../config/models";
import { editCostCapMicroUsd, maxEditsPerJob } from "../codegen/edit-limits";
import { isChargingEnabled } from "../codegen/charging-flag";
import { isModeAAllowedFor, isModeAEnabled } from "../codegen/flags";
import { jobCostCapMicroUsd } from "../codegen/limits";
import { asyncHandler } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";
import { generateStatusLimiter } from "../middleware/rateLimit";

/**
 * Mode A, phase 19: what the most a build or a chat fix can cost the person, in credits.
 *
 *   GET /api/build/pricing
 *
 * These are CEILINGS, not prices: a build stops at its spending cap (codegen/limits.ts) and a fix stops at its
 * own cap (codegen/edit-limits.ts), so a run can never cost more credits than shown here. What a typical run
 * really costs is not known yet (the measurement run has not happened), so no typical price is shown.
 * Whether the person is really charged depends on the switch MODE_A_CHARGING (off by default, phase 19 part 2).
 * The response says which (charging: "on" or "off") so a screen cannot promise a price that is not in force.
 * When it is on, the ceiling is reserved when a build or fix starts and only the real cost is kept.
 *
 * Credits are worked out the way every other paid run is (lib/edit-pricing.ts): provider cost x margin,
 * at the credit price of the person's own plan, rounded up. Same gate as the other Mode A routes.
 */

const flagGate: RequestHandler = (_req, _res, next) => {
  if (isModeAEnabled()) next();
  else next("route");
};

const allowlistGate: RequestHandler = (req, _res, next) => {
  const { user } = getAuth(req);
  if (isModeAAllowedFor({ id: user.id, email: user.email })) next();
  else next("route");
};

const router = Router();

router.get(
  "/build/pricing",
  flagGate,
  requireAuth,
  allowlistGate,
  generateStatusLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const pricing = pricingFor(user.tier);
    // The most expensive model this plan may pick, so "at most" stays true whatever the person chooses.
    const highestCap = Math.max(
      ...MODELS.filter((m) => modelAllowedFor(m.id, user.tier)).map((m) => jobCostCapMicroUsd(process.env, m.id)),
    );
    const highestFixCap = Math.max(
      ...MODELS.filter((m) => modelAllowedFor(m.id, user.tier)).map((m) => editCostCapMicroUsd(process.env, m.id)),
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      success: true,
      charging: isChargingEnabled() ? "on" : "off",
      basis: "ceiling",
      note: isChargingEnabled()
        ? "These are the most a run can ever cost. That much is held when it starts, and only the real cost is kept."
        : "These are the most a run can ever cost. A typical run costs less. Nobody is charged yet.",
      margin: pricing.margin,
      usdPerCredit: pricing.usdPerCredit,
      maxCreditsPerBuild: creditsForMicroUsd(highestCap, pricing),
      maxCreditsPerFix: creditsForMicroUsd(highestFixCap, pricing),
      maxFixesPerBuild: maxEditsPerJob(),
    });
  }),
);

export default router;
