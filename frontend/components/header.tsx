import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { UserAvatar } from "@/components/UserAvatar";
import { BRAND } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { avatarUrlOf } from "@/lib/avatar";
import { tierToneFor } from "@/lib/planDisplay";
import { useSignedInUser } from "@/lib/session";

/**
 * Top bar. Left: brand mark, brand name and the optional BETA badge (the badge describes the
 * product, so it sits with the brand). Right: an Upgrade button (Free plan only), the helper chat
 * button and the account avatar. The avatar shows the Google profile photo when the account has
 * one, otherwise the initials.
 *
 * The Upgrade button is shown while the account is on the Free plan, and also on a paid plan once
 * its credits have run out (the server says so through user.credits.level). It disappears as soon
 * as a paid plan with credits is active. The user is refreshed in the background (lib/session.tsx),
 * so the button follows plan and credit changes without signing out. It opens the Plans screen.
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

/** Below this width the Upgrade button is a round icon; at or above it, it also shows its label. */
const UPGRADE_LABEL_MIN_WIDTH = 480;
/** Below this width the BETA badge steps aside while the Upgrade button is shown, so the brand name is never cut off. */
const COMPACT_WIDTH = 380;

export function Header({ onHelpPress }: HeaderProps) {
  const colors = useColors();
  const user = useSignedInUser();
  const { width } = useWindowDimensions();
  const tone = tierToneFor(user.tier, colors);

  const showUpgrade = user.tier === "free" || user.credits?.level === "exhausted";
  const upgradeHasLabel = width >= UPGRADE_LABEL_MIN_WIDTH;
  const showBeta = SHOW_BETA_BADGE && !(showUpgrade && width < COMPACT_WIDTH);

  return (
    <View style={styles.row}>
      <View style={styles.brandRow}>
        <Image source={LOGO_MARK} style={styles.logoMark} resizeMode="contain" accessible={false} />
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.brandName, { color: colors.foreground }]}>
          {BRAND.name}
        </Text>
        {showBeta ? (
          <View accessibilityLabel="Beta" style={[styles.betaPill, { borderColor: colors.border }]}>
            <Text style={[styles.betaText, { color: colors.primary }]}>BETA</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        {showUpgrade ? (
          <Pressable
            accessibilityLabel="Upgrade your plan"
            accessibilityRole="button"
            onPress={() => router.push("/plans")}
            style={({ pressed }) => [
              styles.upgradeButton,
              upgradeHasLabel ? styles.upgradeButtonWithLabel : styles.upgradeButtonIconOnly,
              { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Feather name="trending-up" size={16} color={colors.primaryForeground} />
            {upgradeHasLabel ? (
              <Text style={[styles.upgradeText, { color: colors.primaryForeground }]}>Upgrade</Text>
            ) : null}
          </Pressable>
        ) : null}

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
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
        >
          <UserAvatar
            borderColor={tone}
            initials={initialsOf(user.displayName, user.email)}
            size={40}
            uri={avatarUrlOf(user)}
          />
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
    gap: 8,
    marginLeft: 12,
  },
  upgradeButton: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    height: 36,
    justifyContent: "center",
  },
  upgradeButtonIconOnly: {
    borderRadius: 18,
    width: 36,
  },
  upgradeButtonWithLabel: {
    borderRadius: 18,
    paddingHorizontal: 14,
  },
  upgradeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  roundButton: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
});
