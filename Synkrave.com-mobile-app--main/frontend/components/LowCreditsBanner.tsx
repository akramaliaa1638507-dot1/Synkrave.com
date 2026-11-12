import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { TIER_GOLD } from "@/lib/planDisplay";
import { useSignedInUser } from "@/lib/session";

/**
 * Credit notice for paid plans. Shown on the home screen only when the server says the
 * wallet is running low ("low": 10% or less of the monthly allowance left, i.e. 90% used) or
 * empty ("exhausted"). Nothing is drawn while there are plenty of credits, and never on Free.
 *
 * The level comes from user.credits.level (decided in backend routes/auth.ts) and the user is
 * refreshed in the background (lib/session.tsx), so this appears and disappears by itself.
 * Tapping it opens the Plans screen.
 */
export function LowCreditsBanner() {
  const colors = useColors();
  const user = useSignedInUser();
  const credits = user.credits;

  if (!credits || credits.level === "ok") {
    return null;
  }

  const exhausted = credits.level === "exhausted";
  const accent = exhausted ? colors.destructive : TIER_GOLD;
  const title = exhausted ? "You're out of credits" : "Your credits are running low";
  const body = exhausted
    ? "Upgrade your plan to keep generating and editing."
    : `${credits.remaining} of ${credits.allotment} monthly credits left. Upgrade before they run out.`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={() => router.push("/plans")}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border, borderLeftColor: accent, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Feather name={exhausted ? "alert-circle" : "alert-triangle"} size={20} color={accent} />
      <View style={styles.textBlock}>
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>{body}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    borderLeftWidth: 3,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
  },
});
