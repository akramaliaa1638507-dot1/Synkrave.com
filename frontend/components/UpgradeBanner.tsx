import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * Standalone home-screen "Upgrade" call-to-action — separate from the account-menu button
 * in header.tsx. The caller decides when to show this (frontend/app/index.tsx renders it
 * only for user.tier === "free"), so this component itself has no tier logic — it's purely
 * presentational, which keeps it reusable if another screen ever wants the same banner.
 */
export interface UpgradeBannerProps {
  onPress: () => void;
}

export function UpgradeBanner({ onPress }: UpgradeBannerProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Upgrade your plan"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.accent, borderColor: colors.primary, opacity: pressed ? 0.88 : 1 },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.primary }]}>
        <Feather name="trending-up" size={18} color={colors.primaryForeground} />
      </View>
      <View style={styles.textWrap}>
        <Text style={[styles.title, { color: colors.foreground }]}>You're on the Free plan</Text>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          Upgrade for more blueprints every month, across every template.
        </Text>
      </View>
      <View style={[styles.ctaPill, { backgroundColor: colors.primary }]}>
        <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>Upgrade</Text>
        <Feather name="arrow-right" size={14} color={colors.primaryForeground} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    height: 40,
    width: 40,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 12.5,
    lineHeight: 17,
  },
  ctaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ctaText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
});
