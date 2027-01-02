import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { goBack } from "@/lib/goBack";
import { useSignedInUser } from "@/lib/session";
import { useToast } from "@/components/ui/Toast";
import {
  api,
  isBillingNotConfigured,
  userFacingMessage,
  type MembershipTier,
  type Plan,
  type SelfServeTier,
} from "@/lib/api";

/** Every paid tier is sold through self-serve checkout; only "free" has no Upgrade button. */
function isSelfServeTier(tier: MembershipTier): tier is SelfServeTier {
  return tier === "starter" || tier === "pro" || tier === "elite" || tier === "enterprise";
}

/**
 * Pricing / upgrade screen. Reads the catalog from GET /api/billing/plans and, on
 * "Upgrade", calls POST /api/billing/checkout for a Paddle Hosted Checkout URL.
 *
 * Starter, Pro, Elite and Enterprise all use the same Upgrade flow. While a tier's
 * Paddle price id isn't set on the backend, checkout() throws
 * "billing_not_configured" — that's expected, not a bug, and is shown as a friendly
 * toast instead of a generic error. Nothing here needs to change once the variant id
 * env vars are set.
 */
/**
 * App Store and Google Play generally require their own billing for digital goods, and this screen
 * pays through Paddle. So the phone apps only show the plans (phase 47). The web build keeps buying.
 */
const CAN_BUY_HERE = Platform.OS === "web";

export default function PlansScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const user = useSignedInUser();

  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutTier, setCheckoutTier] = useState<MembershipTier | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.billing
      .getPlans()
      .then(({ plans: result }) => {
        if (!cancelled) setPlans(result);
      })
      .catch((err) => {
        if (!cancelled) toast.error("Couldn't load plans", userFacingMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // toast identity is stable per AuthProvider; safe to omit from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentPrice = plans.find((plan) => plan.tier === user.tier)?.priceUsdMonthly ?? 0;
  const [interval, setBillingInterval] = useState<"month" | "year">("month");
  const [offer, setOffer] = useState<{ tier: "pro" | "elite"; amount: string; credits: number } | null>(null);

  /** Paying users: first tap shows the price, second tap pays. */
  const changePlan = async (tier: "pro" | "elite") => {
    setCheckoutTier(tier);
    try {
      if (offer?.tier !== tier) {
        setOffer({ tier, ...(await api.billing.previewUpgrade(tier)) });
      } else {
        await api.billing.confirmUpgrade(tier);
        setOffer(null);
        toast.success("Plan changed", "Your new plan and credits appear within a minute.");
      }
    } catch (err) {
      setOffer(null);
      toast.error("Couldn't change plan", userFacingMessage(err));
    } finally {
      setCheckoutTier(null);
    }
  };

  const upgrade = async (tier: SelfServeTier) => {
    if (tier === user.tier) return;
    if (user.tier !== "free") {
      if (tier === "pro" || tier === "elite") await changePlan(tier);
      return;
    }
    setCheckoutTier(tier);
    try {
      const { url } = await api.billing.checkout(tier, interval);
      await Linking.openURL(url);
    } catch (err) {
      if (isBillingNotConfigured(err)) {
        toast.info("Almost there", userFacingMessage(err));
      } else {
        toast.error("Couldn't start checkout", userFacingMessage(err));
      }
    } finally {
      setCheckoutTier(null);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingTop: insets.top + 12 }]}
    >
      <View style={styles.headerRow}>
        <Pressable onPress={() => goBack()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Plans</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : (
        <View style={{ gap: 14 }}>
          {CAN_BUY_HERE && user.tier === "free" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["month", "year"] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: interval === value }}
                  onPress={() => setBillingInterval(value)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1,
                    borderRadius: colors.radius,
                    borderColor: interval === value ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>{value === "month" ? "Monthly" : "Yearly"}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {plans.map((plan) => {
            const isCurrent = plan.tier === user.tier;
            const isBusy = checkoutTier === plan.tier;
            return (
              <View key={plan.tier} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.cardTop}>
                  <Text style={[styles.planName, { color: colors.foreground }]}>{plan.name}</Text>
                  {isCurrent ? (
                    <View style={[styles.currentPill, { borderColor: colors.primary }]}>
                      <Text style={{ color: colors.primary, fontSize: 11 }}>CURRENT</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.price, { color: colors.foreground }]}>
                  {plan.tier === "enterprise"
                    ? "Contact sales"
                    : plan.priceUsdMonthly === 0
                      ? "$0"
                      : user.tier === "free" && interval === "year" && plan.priceUsdYearly !== null
                        ? `$${plan.priceUsdYearly}/yr`
                        : `$${plan.priceUsdMonthly}/mo`}
                </Text>
                <Text style={[styles.description, { color: colors.mutedForeground }]}>{plan.description}</Text>

                {!CAN_BUY_HERE ? null : plan.tier === "enterprise" && !isCurrent ? (
                  <Pressable
                    onPress={() => Linking.openURL("mailto:hello@synkrave.com?subject=Enterprise%20plan")}
                    style={({ pressed }) => [styles.upgradeButton, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
                  >
                    <Text style={{ color: colors.background, fontWeight: "600" }}>Contact sales</Text>
                  </Pressable>
                ) : !isCurrent && isSelfServeTier(plan.tier) && (user.tier === "free" || plan.priceUsdMonthly > currentPrice) ? (
                  <Pressable
                    disabled={isBusy}
                    onPress={() => upgrade(plan.tier as SelfServeTier)}
                    style={({ pressed }) => [
                      styles.upgradeButton,
                      { backgroundColor: colors.primary, opacity: pressed || isBusy ? 0.8 : 1 },
                    ]}
                  >
                    {isBusy ? (
                      <ActivityIndicator color={colors.background} />
                    ) : (
                      <Text style={{ color: colors.background, fontWeight: "600" }}>
                        {offer?.tier === plan.tier ? `Pay ${offer.amount}` : "Upgrade"}
                      </Text>
                    )}
                  </Pressable>
                ) : null}
                {offer?.tier === plan.tier ? (
                  <Text style={[styles.description, { color: colors.foreground }]}>
                    {`Your saved card is charged ${offer.amount} now, and you get ${offer.credits} extra credits.`}
                  </Text>
                ) : null}
              </View>
            );
          })}
          <Text style={[styles.footnote, { color: colors.mutedForeground }]}>
            Each generation or edit uses credits based on its size.
            {CAN_BUY_HERE ? "" : " Plans cannot be bought or changed in this app."}
          </Text>
        </View>
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, paddingBottom: 40, gap: 20 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 17, fontWeight: "600" },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 6,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  planName: { fontSize: 16, fontWeight: "700" },
  currentPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  price: { fontSize: 24, fontWeight: "700", marginTop: 4 },
  description: { fontSize: 13, lineHeight: 18 },
  footnote: { fontSize: 12, lineHeight: 17, textAlign: "center", paddingHorizontal: 8 },
  upgradeButton: {
    marginTop: 10,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
});
