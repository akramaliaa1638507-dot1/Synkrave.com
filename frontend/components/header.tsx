import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { tierToneFor } from "@/lib/planDisplay";
import { useSignedInUser } from "@/lib/session";

/**
 * Top bar: brand, optional BETA badge, help button and the account avatar.
 *
 * Tapping the avatar goes straight to the full account screen (app/account.tsx) — there is
 * no intermediate dropdown/menu here anymore. Identity, plan details, and all account
 * actions (upgrade, sign out, sign out everywhere, delete account) live on that screen so
 * they're all visible in one tap, with nothing hidden behind a "see details" step.
 */
export interface HeaderProps {
  onHelpPress?: () => void;
}

function initialsOf(displayName: string | null, email: string): string {
  const name = displayName?.trim();
  if (name) {
    const parts = name.split(/\s+/).filter((part) => part !== "");
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    const letters = `${first}${last}`.toUpperCase();
    if (letters !== "") {
      return letters;
    }
  }
  return (email[0] ?? "?").toUpperCase();
}

// Official brand mark: the cyan chevron logo, cropped to its content (189x170, transparent).
const LOGO_MARK = require("../assets/images/logo-mark.png");

// BETA badge switch. Shown by default. Set EXPO_PUBLIC_SHOW_BETA_BADGE to "0" or "false" in the
// build environment (Vercel: Settings > Environment Variables, then redeploy) to hide it.
// Expo inlines EXPO_PUBLIC_* values at build time, so the full name must be written out here.
const SHOW_BETA_BADGE = !["0", "false"].includes(
  (process.env.EXPO_PUBLIC_SHOW_BETA_BADGE ?? "").trim().toLowerCase(),
);

export function Header({ onHelpPress }: HeaderProps) {
  const colors = useColors();
  const user = useSignedInUser();
  const tone = tierToneFor(user.tier, colors);

  return (
    <View style={styles.row}>
      <View accessible accessibilityLabel={BRAND.name} accessibilityRole="header" style={styles.brandRow}>
        <Image
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
          source={LOGO_MARK}
          style={styles.logoMark}
          resizeMode="contain"
        />
        <Text numberOfLines={1} style={[styles.brandName, { color: colors.foreground }]}>
          {BRAND.name}
        </Text>
      </View>

      <View style={styles.actions}>
        {onHelpPress ? (
          <Pressable
            accessibilityLabel="Help and support"
            accessibilityRole="button"
            onPress={onHelpPress}
            style={({ pressed }) => [
              styles.roundButton,
              { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Feather name="help-circle" size={18} color={colors.mutedForeground} />
          </Pressable>
        ) : null}

        {SHOW_BETA_BADGE ? (
          <View accessibilityLabel="Beta" style={[styles.betaPill, { borderColor: colors.border }]}>
            <View style={[styles.betaDot, { backgroundColor: colors.primary }]} />
            <Text style={[styles.betaText, { color: colors.mutedForeground }]}>BETA</Text>
          </View>
        ) : null}

        <Pressable
          accessibilityLabel={`Open your account, signed in as ${user.email}`}
          accessibilityRole="button"
          onPress={() => router.push("/account")}
          style={({ pressed }) => [
            styles.avatar,
            { backgroundColor: colors.accent, borderColor: tone, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.avatarText, { color: colors.foreground }]}>
            {initialsOf(user.displayName, user.email)}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    flexShrink: 1,
    gap: 10,
  },
  logoMark: {
    height: 30,
    aspectRatio: 189 / 170,
  },
  brandName: {
    flexShrink: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
  },
  actions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  roundButton: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  betaPill: {
    alignItems: "center",
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    height: 26,
    paddingHorizontal: 8,
  },
  betaDot: {
    borderRadius: 2.5,
    height: 5,
    width: 5,
  },
  betaText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    letterSpacing: 1.2,
  },
  avatar: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 2,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  avatarText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
});
