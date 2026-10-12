import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { tierToneFor } from "@/lib/planDisplay";
import { useSignedInUser } from "@/lib/session";

/**
 * Top bar. Left: brand mark, brand name and the optional BETA badge (the badge describes the
 * product, so it sits with the brand). Right: the helper chat button and the account avatar,
 * both the same size.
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
// Rendered at an explicit 40x36 (same ratio) so layout never depends on image metadata.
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
      <View style={styles.brandRow}>
        <Image source={LOGO_MARK} style={styles.logoMark} resizeMode="contain" accessible={false} />
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.brandName, { color: colors.foreground }]}>
          {BRAND.name}
        </Text>
        {SHOW_BETA_BADGE ? (
          <View accessibilityLabel="Beta" style={[styles.betaPill, { borderColor: colors.border }]}>
            <Text style={[styles.betaText, { color: colors.primary }]}>BETA</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        {onHelpPress ? (
          <Pressable
            accessibilityLabel="Open Synkrave helper"
            accessibilityRole="button"
            onPress={onHelpPress}
            style={({ pressed }) => [
              styles.roundButton,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Feather name="message-circle" size={18} color={colors.foreground} />
          </Pressable>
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
    gap: 8,
    minWidth: 0,
  },
  logoMark: {
    height: 36,
    width: 40,
  },
  brandName: {
    flexShrink: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
  },
  betaPill: {
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  betaText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 9,
    letterSpacing: 1.2,
  },
  actions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginLeft: 12,
  },
  roundButton: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: "center",
    width: 40,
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
