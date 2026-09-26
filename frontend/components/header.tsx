import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BRAND } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import type { AuthUser, MembershipTier, Plan } from "@/lib/api";
import { useSignedInUser, useSession } from "@/lib/session";

/**
 * Top bar: brand, BETA badge, help button and the account menu.
 *
 * The account menu shows who is signed in, the current plan and its limit, and the sign-out
 * actions. Everything shown comes from the server through the session, never from the device.
 *
 * The plan-action button's label and style are derived entirely from user.tier:
 *   free tier      -> "Upgrade", filled/prominent — a clear call to action
 *   any paid tier  -> "Manage plan", subtle/outlined — the tier is already shown above it
 * This needs no extra logic when a subscription expires: the backend's subscription_expired
 * webhook (backend/src/routes/webhooks.ts) reverts users.tier to "free" server-side, and the
 * next time the session is fetched, user.tier is "free" again, so this button reverts to
 * "Upgrade" automatically — there is nothing to track or reset on the client.
 *
 * Props are optional buttons. A menu item only appears when its handler is passed:
 *   onHelpPress    the help button and the "Help and support" item
 *   onPlansPress   the plan-action button in the plan card
 */

export interface HeaderProps {
  onHelpPress?: () => void;
  onPlansPress?: () => void;
}

const MENU_WIDTH = 340;
const CONFIRM_WINDOW_MS = 4000;
const GOLD = "#FBBF24";
/** Arbitrary design choice — not from an existing brand palette. Adjust if you have one. */
const ELITE_VIOLET = "#A78BFA";
const ENTERPRISE_GRAPHITE_BLUE = "#64748B";

function initialsOf(user: AuthUser): string {
  const name = user.displayName?.trim();
  if (name) {
    const parts = name.split(/\s+/).filter((part) => part !== "");
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    const letters = `${first}${last}`.toUpperCase();
    if (letters !== "") {
      return letters;
    }
  }
  return (user.email[0] ?? "?").toUpperCase();
}

function nameOf(user: AuthUser): string {
  const name = user.displayName?.trim();
  return name ? name : (user.email.split("@")[0] ?? user.email);
}

function priceOf(plan: Plan): string {
  if (plan.tier === "enterprise") return `From $${plan.priceUsdMonthly} per month`;
  return plan.priceUsdMonthly === 0 ? "Free" : `$${plan.priceUsdMonthly} per month`;
}

function limitOf(plan: Plan): string {
  const { kind, runs } = plan.limit;
  const noun = runs === 1 ? "blueprint" : "blueprints";
  return kind === "lifetime" ? `${runs} ${noun} for the life of your account` : `${runs} ${noun} per month`;
}

export function Header({ onHelpPress, onPlansPress }: HeaderProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const user = useSignedInUser();
  const { logout, logoutAll } = useSession();

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (confirmTimer.current !== null) {
        clearTimeout(confirmTimer.current);
      }
    },
    [],
  );

  const tierTone: Record<MembershipTier, string> = {
    free: colors.mutedForeground,
    starter: colors.primary,
    pro: GOLD,
    elite: ELITE_VIOLET,
    enterprise: ENTERPRISE_GRAPHITE_BLUE,
  };
  const tone = tierTone[user.tier];
  const isFreeTier = user.tier === "free";

  const closeMenu = () => {
    setMenuOpen(false);
    setConfirmAll(false);
    if (confirmTimer.current !== null) {
      clearTimeout(confirmTimer.current);
      confirmTimer.current = null;
    }
  };

  const handleSignOut = () => {
    closeMenu();
    void logout();
  };

  const handleSignOutAll = () => {
    if (!confirmAll) {
      setConfirmAll(true);
      confirmTimer.current = setTimeout(() => setConfirmAll(false), CONFIRM_WINDOW_MS);
      return;
    }
    closeMenu();
    void logoutAll();
  };

  const panelWidth = Math.min(MENU_WIDTH, width - 24);

  return (
    <View style={styles.row}>
      {/* Item #7: logo/profile position swap. Same two groups as before (brand group, actions
          group with help/beta/avatar) — only which side they render on has changed. Rendering
          `actions` first and `brandRow` second puts actions on the left and brand on the right,
          since the parent `row` is a flex-row with justifyContent: "space-between". */}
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

        <View style={[styles.betaPill, { borderColor: colors.border }]}>
          <View style={[styles.betaDot, { backgroundColor: colors.primary }]} />
          <Text style={[styles.betaText, { color: colors.mutedForeground }]}>BETA</Text>
        </View>

        <Pressable
          accessibilityLabel={`Account menu for ${user.email}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [
            styles.avatar,
            { backgroundColor: colors.accent, borderColor: tone, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.avatarText, { color: colors.foreground }]}>{initialsOf(user)}</Text>
        </Pressable>
      </View>

      <View style={styles.brandRow}>
        <View style={[styles.brandMark, { backgroundColor: colors.accent }]}>
          <Feather name="zap" size={18} color={colors.primary} />
        </View>
        <Text accessibilityRole="header" style={[styles.brandName, { color: colors.foreground }]}>
          {BRAND.name}
        </Text>
      </View>

      <Modal animationType="fade" onRequestClose={closeMenu} transparent visible={menuOpen}>
        <Pressable
          accessibilityLabel="Close account menu"
          onPress={closeMenu}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="box-none"
          style={[styles.panelAnchor, { paddingTop: insets.top + 60 }]}
        >
          <View
            accessibilityViewIsModal
            style={[
              styles.panel,
              { backgroundColor: colors.card, borderColor: colors.border, width: panelWidth },
            ]}
          >
            <View style={styles.identity}>
              <View style={[styles.avatarLarge, { backgroundColor: colors.accent, borderColor: tone }]}>
                <Text style={[styles.avatarLargeText, { color: colors.foreground }]}>{initialsOf(user)}</Text>
              </View>
              <View style={styles.identityText}>
                <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>
                  {nameOf(user)}
                </Text>
                <Text numberOfLines={1} style={[styles.email, { color: colors.mutedForeground }]}>
                  {user.email}
                </Text>
                {user.role === "admin" ? (
                  <Text style={[styles.adminTag, { color: colors.primary }]}>ADMIN</Text>
                ) : null}
              </View>
            </View>

            <View style={[styles.planCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <View style={styles.planTop}>
                <Text style={[styles.planLabel, { color: colors.mutedForeground }]}>CURRENT PLAN</Text>
                <View style={[styles.tierBadge, { borderColor: tone }]}>
                  <Text style={[styles.tierBadgeText, { color: tone }]}>{user.plan.name.toUpperCase()}</Text>
                </View>
              </View>
              <Text style={[styles.planPrice, { color: colors.foreground }]}>{priceOf(user.plan)}</Text>
              <Text style={[styles.planLimit, { color: colors.mutedForeground }]}>{limitOf(user.plan)}</Text>
              {onPlansPress ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    closeMenu();
                    onPlansPress();
                  }}
                  style={({ pressed }) =>
                    isFreeTier
                      ? [
                          styles.plansButtonPrimary,
                          { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
                        ]
                      : [
                          styles.plansButton,
                          { borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
                        ]
                  }
                >
                  <Feather
                    name={isFreeTier ? "trending-up" : "settings"}
                    size={15}
                    color={isFreeTier ? colors.primaryForeground : colors.primary}
                  />
                  <Text
                    style={
                      isFreeTier
                        ? [styles.plansButtonTextPrimary, { color: colors.primaryForeground }]
                        : [styles.plansButtonText, { color: colors.primary }]
                    }
                  >
                    {isFreeTier ? "Upgrade" : "Manage plan"}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {onHelpPress ? (
              <MenuRow
                icon="life-buoy"
                label="Help and support"
                onPress={() => {
                  closeMenu();
                  onHelpPress();
                }}
              />
            ) : null}
            {user.role === "admin" ? (
              <MenuRow
                icon="users"
                label="Admin panel"
                onPress={() => {
                  closeMenu();
                  router.push("/admin");
                }}
              />
            ) : null}
            <MenuRow icon="log-out" label="Sign out" onPress={handleSignOut} />
            <MenuRow
              danger
              icon="shield-off"
              label={confirmAll ? "Tap again to sign out everywhere" : "Sign out of all devices"}
              onPress={handleSignOutAll}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const colors = useColors();
  const tone = danger ? colors.destructive : colors.foreground;

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, { backgroundColor: pressed ? colors.accent : "transparent" }]}
    >
      <Feather name={icon} size={17} color={tone} />
      <Text style={[styles.menuLabel, { color: tone }]}>{label}</Text>
    </Pressable>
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
    gap: 10,
  },
  brandMark: {
    alignItems: "center",
    borderRadius: 10,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  brandName: {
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
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    height: 32,
    paddingHorizontal: 11,
  },
  betaDot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  betaText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.6,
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
  panelAnchor: {
    alignItems: "flex-start",
    paddingHorizontal: 12,
  },
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: "hidden",
    paddingBottom: 6,
  },
  identity: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    padding: 16,
  },
  avatarLarge: {
    alignItems: "center",
    borderRadius: 26,
    borderWidth: 2,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  avatarLargeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  email: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  adminTag: {
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 1.6,
    marginTop: 2,
  },
  planCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
    marginHorizontal: 12,
    padding: 14,
  },
  planTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  planLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.8,
  },
  tierBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  tierBadgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 1.4,
  },
  planPrice: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    marginTop: 6,
  },
  planLimit: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  plansButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  plansButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  plansButtonPrimary: {
    alignItems: "center",
    alignSelf: "stretch",
    borderRadius: 10,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  plansButtonTextPrimary: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  divider: {
    height: 1,
    marginVertical: 8,
  },
  menuRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 18,
  },
  menuLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
  },
});
