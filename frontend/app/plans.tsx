import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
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

// TODO: replace with the real sales/contact inbox before shipping.
const ENTERPRISE_CONTACT_EMAIL = "sales@synkrave.com";

function isSelfServeTier(tier: MembershipTier): tier is SelfServeTier {
  return tier === "starter" || tier === "pro" || tier === "elite";
}

/**
 * Pricing / upgrade screen. Reads the catalog from GET /api/billing/plans and, on
 * "Upgrade", calls POST /api/billing/checkout for a Lemon Squeezy Hosted Checkout URL.
 *
 * While the Lemon Squeezy store application is pending, checkout() throws
 * "billing_not_configured" for every paid tier — that's expected, not a bug, and is
 * shown as a friendly toast instead of a generic error. Nothing here needs to change
 * once Lemon Squeezy approves the store and the variant id env vars are set.
 *
 * Enterprise has a real, non-null priceUsdMonthly (currently $299, "starting at" —
 * see backend/src/config/plans.ts) and is never a self-serve checkout target, so its
 * price is displayed with a "From" prefix and its CTA is "Contact sales" instead of
 * "Upgrade", keyed off plan.tier directly rather than a null price check.
 */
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

  const upgrade = async (tier: SelfServeTier) => {
    if (tier === user.tier) return;
    setCheckoutTier(tier);
    try {
      const { url } = await api.billing.checkout(tier, "month");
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
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Plans</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : (
        <View style={{ gap: 14 }}>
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
                    ? `From $${plan.priceUsdMonthly}/mo`
                    : plan.priceUsdMonthly === 0
                      ? "Free"
                      : `$${plan.priceUsdMonthly}/mo`}
                </Text>
                <Text style={[styles.description, { color: colors.mutedForeground }]}>{plan.description}</Text>

                {!isCurrent && isSelfServeTier(plan.tier) ? (
                  <Pressable
                    disabled={isBusy}
                    onPress={() => upgrade(plan.tier)}
                    style={({ pressed }) => [
                      styles.upgradeButton,
                      { backgroundColor: colors.primary, opacity: pressed || isBusy ? 0.8 : 1 },
                    ]}
                  >
                    {isBusy ? (
                      <ActivityIndicator color={colors.background} />
                    ) : (
                      <Text style={{ color: colors.background, fontWeight: "600" }}>Upgrade</Text>
                    )}
                  </Pressable>
                ) : null}

                {!isCurrent && plan.tier === "enterprise" ? (
                  <Pressable
                    onPress={() => Linking.openURL(`mailto:${ENTERPRISE_CONTACT_EMAIL}?subject=Enterprise%20plan`)}
                    style={({ pressed }) => [
                      styles.upgradeButton,
                      { borderWidth: 1, borderColor: colors.primary, opacity: pressed ? 0.8 : 1 },
                    ]}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "600" }}>Contact sales</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <View style={[styles.comingSoonCard, { borderColor: colors.border }]}>
        <View style={[styles.comingSoonPill, { borderColor: colors.primary }]}>
          <Feather name="clock" size={11} color={colors.primary} />
          <Text style={[styles.comingSoonPillText, { color: colors.primary }]}>COMING SOON</Text>
        </View>
        <Text style={[styles.comingSoonTitle, { color: colors.foreground }]}>Full-stack app generation</Text>
        <Text style={[styles.comingSoonBody, { color: colors.mutedForeground }]}>
          Blueprints today, a complete generated codebase next — every tier here will carry forward once it ships.
        </Text>
      </View>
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
  upgradeButton: {
    marginTop: 10,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  comingSoonCard: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 16,
    padding: 16,
    gap: 6,
    marginTop: 4,
  },
  comingSoonPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  comingSoonPillText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  comingSoonTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 4,
  },
  comingSoonBody: {
    fontSize: 13,
    lineHeight: 18,
  },
});
