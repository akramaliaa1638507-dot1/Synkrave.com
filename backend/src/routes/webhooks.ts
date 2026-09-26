async function handleEvent(eventName: string | undefined, payload: any): Promise<void> {
  switch (eventName) {
    case "subscription_created":
    case "subscription_updated":
    case "subscription_payment_success": {
      const userId: string | undefined = payload?.meta?.custom_data?.user_id;
      const tier: unknown = payload?.meta?.custom_data?.tier;

      if (!userId || !isMembershipTier(tier)) {
        throw new Error(
          `Missing or unrecognized user_id/tier in webhook custom_data: ${JSON.stringify(payload?.meta?.custom_data)}`,
        );
      }

      const plan = getPlan(tier);

      await db.update(users).set({ tier }).where(eq(users.id, userId));
      await grantTokens({
        userId,
        amount: plan.limit.runs,
        source: "tier_allotment",
        note: `${eventName} — ${tier}`,
      });
      break;
    }
    case "subscription_cancelled": {
      // Standard practice: cancellation stops the NEXT renewal, it does not revoke
      // access already paid for. users.tier is intentionally left untouched here —
      // the user keeps their current tier and features until the paid period actually
      // ends (subscription_expired, below). Existing token grants are untouched either
      // way, per policy: each grant's 365-day clock is independent of subscription status.
      break;
    }
    case "subscription_expired": {
      // The paid period has genuinely ended — either the user cancelled and rode it out,
      // or payment failed and LS gave up retrying. This is the actual access cutoff:
      // revert to free. Existing token grants are still left untouched — they keep
      // expiring on their own 365-day schedules regardless of tier.
      const userId: string | undefined = payload?.meta?.custom_data?.user_id;
      if (!userId) {
        throw new Error(`Missing user_id in subscription_expired custom_data: ${JSON.stringify(payload?.meta)}`);
      }
      await db.update(users).set({ tier: "free" }).where(eq(users.id, userId));
      break;
    }
    default:
      break;
  }
}
