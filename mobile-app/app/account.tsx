import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomTabBar } from "@/components/BottomTabBar";
import { useColors } from "@/hooks/useColors";
import { BRAND, supportMailto } from "@/constants/brand";
import { api, isApiError, userFacingMessage } from "@/lib/api";
import { avatarUrlOf } from "@/lib/avatar";
import { goBack } from "@/lib/goBack";
import { limitOf, priceOf, tierToneFor } from "@/lib/planDisplay";
import { useSession, useSignedInUser } from "@/lib/session";
import { useToast } from "@/components/ui/Toast";
import { FeedbackModal } from "@/components/FeedbackModal";
import { UserAvatar } from "@/components/UserAvatar";

const CONFIRM_WINDOW_MS = 4000;
const DELETE_CONFIRM_WORD = "DELETE";

/**
 * Full-screen account page, reached by tapping the avatar in header.tsx. Replaces the old
 * small dropdown menu — everything (identity, plan, support, sign-out actions, delete
 * account) is visible right away, with nothing behind an extra "see details" tap.
 *
 * Wording/placement decisions made here, since "professional convention" was asked for
 * rather than a specific spec:
 *   - "Log out" (not "Sign out") — matches Linear/Vercel/GitHub-style developer-tool SaaS,
 *     which is the closest tonal reference for this product.
 *   - Destructive actions (Delete account) sit at the very bottom, visually separated by
 *     extra spacing and a red/outlined style, so they can't be tapped by muscle-memory
 *     right after a routine action like "Log out everywhere" — the same separation GitHub
 *     and Vercel use on their own account-settings pages.
 */
export default function AccountScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const user = useSignedInUser();
  const { logout, logoutAll, deleteAccount } = useSession();

  const [confirmAllLogout, setConfirmAllLogout] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const tone = tierToneFor(user.tier, colors);
  const isFreeTier = user.tier === "free";

  const initials = (() => {
    const name = user.displayName?.trim();
    if (name) {
      const parts = name.split(/\s+/).filter(Boolean);
      const first = parts[0]?.[0] ?? "";
      const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
      const letters = `${first}${last}`.toUpperCase();
      if (letters !== "") return letters;
    }
    return (user.email[0] ?? "?").toUpperCase();
  })();

  const displayName = user.displayName?.trim() || user.email.split("@")[0] || user.email;

  const goToPlans = () => router.push("/plans");

  const [canCancel, setCanCancel] = useState(false);
  useEffect(() => {
    if (isFreeTier) return;
    let active = true;
    // No answer means no button: cancelling by email still works.
    api
      .getSubscription()
      .then((state) => {
        if (active) setCanCancel(state.canCancel);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isFreeTier]);

  const askCancel = () => {
    Alert.alert("Cancel your subscription?", "Your plan stays active until the end of the period you already paid for.", [
      { text: "Keep my plan", style: "cancel" },
      {
        text: "Yes, cancel",
        style: "destructive",
        onPress: () => {
          api
            .cancelSubscription()
            .then(() => {
              setCanCancel(false);
              toast.success("Subscription cancelled", "It will not renew.");
            })
            .catch((error) => toast.error("Couldn't cancel", userFacingMessage(error)));
        },
      },
    ]);
  };

  const handleLogoutAll = () => {
    if (!confirmAllLogout) {
      setConfirmAllLogout(true);
      confirmTimer.current = setTimeout(() => setConfirmAllLogout(false), CONFIRM_WINDOW_MS);
      return;
    }
    if (confirmTimer.current !== null) clearTimeout(confirmTimer.current);
    void logoutAll();
  };

  const openDeleteModal = () => {
    // The server refuses to delete an account with a paid plan. Say so right away instead of
    // letting the person fill in the whole confirmation first.
    if (!isFreeTier) {
      toast.info(
        "Cancel your plan first",
        "Your paid plan is still active. Cancel your subscription first, then you can delete your account once the plan ends.",
      );
      return;
    }
    setDeleteConfirmText("");
    setDeletePassword("");
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteModalOpen(false);
  };

  const canSubmitDelete = deleteConfirmText.trim().toUpperCase() === DELETE_CONFIRM_WORD && !deleting;

  const submitDelete = async () => {
    if (!canSubmitDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteAccount(deletePassword.trim() || undefined);
      // On success, deleteAccount() clears the session; AuthGate (app/_layout.tsx) then
      // swaps straight to the sign-in screen on its own — no manual navigation needed here.
    } catch (error) {
      if (isApiError(error) && error.code === "password_required") {
        setDeleteError("Enter your password to confirm account deletion.");
      } else {
        setDeleteError(userFacingMessage(error, "Couldn't delete your account. Please try again."));
      }
      setDeleting(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 12 }]}
      >
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack()} hitSlop={12}>
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.title, { color: colors.foreground }]}>Account</Text>
          <View style={{ width: 22 }} />
        </View>

        {/* Identity — directly visible, no extra tap required. */}
        <View style={styles.identityRow}>
          <UserAvatar borderColor={tone} initials={initials} size={60} uri={avatarUrlOf(user)} />
          <View style={styles.identityText}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>
              {displayName}
            </Text>
            <Text numberOfLines={1} style={[styles.email, { color: colors.mutedForeground }]}>
              {user.email}
            </Text>
            {user.role === "admin" ? <Text style={[styles.adminTag, { color: colors.primary }]}>ADMIN</Text> : null}
          </View>
        </View>

        {/* Plan — directly visible, same card content the old dropdown showed, now the first thing under identity. */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.planTop}>
            <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>CURRENT PLAN</Text>
            <View style={[styles.tierBadge, { borderColor: tone }]}>
              <Text style={[styles.tierBadgeText, { color: tone }]}>{user.plan.name.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={[styles.planPrice, { color: colors.foreground }]}>{priceOf(user.plan)}</Text>
          <Text style={[styles.planLimit, { color: colors.mutedForeground }]}>{limitOf(user.plan)}</Text>

          <View style={isFreeTier ? undefined : styles.planActions}>
          <Pressable
            accessibilityRole="button"
            onPress={goToPlans}
            style={({ pressed }) =>
              isFreeTier
                ? [styles.planButtonPrimary, { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 }]
                : [styles.planButton, { borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]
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
                  ? [styles.planButtonTextPrimary, { color: colors.primaryForeground }]
                  : [styles.planButtonText, { color: colors.primary }]
              }
            >
              {isFreeTier ? "Upgrade" : "Manage plan"}
            </Text>
          </Pressable>
          {!isFreeTier && canCancel ? (
            <Pressable
              accessibilityRole="button"
              onPress={askCancel}
              style={({ pressed }) => [styles.planButton, { borderColor: colors.destructive, opacity: pressed ? 0.75 : 1 }]}
            >
              <Text style={[styles.planButtonText, { color: colors.destructive }]}>Cancel plan</Text>
            </Pressable>
          ) : null}
          </View>
        </View>

        {/* Routine actions. */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {user.role === "admin" ? (
            <MenuRow icon="users" label="Admin panel" onPress={() => router.push("/admin")} />
          ) : null}
          <MenuRow
            icon="life-buoy"
            label="Contact support"
            sublabel={BRAND.supportEmail}
            onPress={() => Linking.openURL(supportMailto("Support request"))}
          />
          <MenuRow icon="message-square" label="Send feedback" onPress={() => setFeedbackOpen(true)} />
          <MenuRow icon="file-text" label="Terms of Service" onPress={() => void Linking.openURL(BRAND.termsUrl)} />
          <MenuRow icon="lock" label="Privacy Policy" onPress={() => void Linking.openURL(BRAND.privacyUrl)} />
          <MenuRow icon="log-out" label="Log out" onPress={() => void logout()} />
          <MenuRow
            icon="shield-off"
            label={confirmAllLogout ? "Tap again to log out everywhere" : "Log out of all devices"}
            onPress={handleLogoutAll}
            tone={confirmAllLogout ? "warning" : "default"}
          />
        </View>

        {/* Destructive — separated by extra space and a distinct red style, deliberately the
            last thing on the screen, so it can't be hit by habit right after a routine action. */}
        <View style={styles.dangerZone}>
          <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>DANGER ZONE</Text>
          <Pressable
            accessibilityRole="button"
            onPress={openDeleteModal}
            style={({ pressed }) => [
              styles.deleteButton,
              { borderColor: colors.destructive, opacity: pressed ? 0.75 : 1 },
            ]}
          >
            <Feather name="trash-2" size={16} color={colors.destructive} />
            <Text style={[styles.deleteButtonText, { color: colors.destructive }]}>Delete account</Text>
          </Pressable>
        </View>

        <FeedbackModal visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

        <Modal animationType="fade" transparent visible={deleteModalOpen} onRequestClose={closeDeleteModal}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.modalHeaderRow}>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>Delete your account</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={closeDeleteModal} hitSlop={10}>
                  <Feather name="x" size={20} color={colors.mutedForeground} />
                </Pressable>
              </View>

              <Text style={[styles.modalBody, { color: colors.mutedForeground }]}>
                This permanently deletes your account, your blueprints, and your billing history. This
                cannot be undone.
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Type {DELETE_CONFIRM_WORD} to confirm
              </Text>
              <TextInput
                accessibilityLabel={`Type ${DELETE_CONFIRM_WORD} to confirm`}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!deleting}
                onChangeText={setDeleteConfirmText}
                placeholder={DELETE_CONFIRM_WORD}
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, { borderColor: colors.border, color: colors.foreground }]}
                value={deleteConfirmText}
              />

              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Password (only if your account has one)
              </Text>
              <TextInput
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!deleting}
                onChangeText={setDeletePassword}
                placeholder="Your password"
                placeholderTextColor={colors.mutedForeground}
                secureTextEntry
                style={[styles.input, { borderColor: colors.border, color: colors.foreground }]}
                value={deletePassword}
              />

              {deleteError ? (
                <Text style={[styles.modalError, { color: colors.destructive }]}>{deleteError}</Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !canSubmitDelete }}
                disabled={!canSubmitDelete}
                onPress={submitDelete}
                style={({ pressed }) => [
                  styles.confirmDeleteButton,
                  {
                    backgroundColor: colors.destructive,
                    opacity: !canSubmitDelete ? 0.4 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.confirmDeleteText}>Permanently delete my account</Text>
                )}
              </Pressable>

              <Pressable accessibilityRole="button" onPress={closeDeleteModal} style={styles.cancelRow} disabled={deleting}>
                <Text style={[styles.cancelText, { color: colors.mutedForeground }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </ScrollView>
    )
      <BottomTabBar active="account" />
    </View>
  );
}

function MenuRow({
  icon,
  label,
  sublabel,
  onPress,
  tone = "default",
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  sublabel?: string;
  onPress: () => void;
  tone?: "default" | "warning";
}) {
  const colors = useColors();
  const color = tone === "warning" ? colors.destructive : colors.foreground;

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, { backgroundColor: pressed ? colors.accent : "transparent" }]}
    >
      <Feather name={icon} size={17} color={color} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuLabel, { color }]}>{label}</Text>
        {sublabel ? <Text style={[styles.menuSublabel, { color: colors.mutedForeground }]}>{sublabel}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 17, fontWeight: "600" },

  identityRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  identityText: { flex: 1, gap: 2 },
  name: { fontFamily: "Inter_700Bold", fontSize: 19 },
  email: { fontFamily: "Inter_400Regular", fontSize: 14 },
  adminTag: { fontFamily: "Inter_700Bold", fontSize: 10, letterSpacing: 1.6, marginTop: 2 },

  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 4 },
  sectionLabel: { fontFamily: "Inter_600SemiBold", fontSize: 11, letterSpacing: 1.8 },
  planTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tierBadge: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  tierBadgeText: { fontFamily: "Inter_700Bold", fontSize: 10, letterSpacing: 1.4 },
  planPrice: { fontFamily: "Inter_700Bold", fontSize: 22, marginTop: 6 },
  planLimit: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 },

  planButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  planButtonText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  planButtonPrimary: {
    alignItems: "center",
    alignSelf: "stretch",
    borderRadius: 10,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 12,
    paddingVertical: 11,
  },
  planButtonTextPrimary: { fontFamily: "Inter_700Bold", fontSize: 14 },

  menuRow: {
    alignItems: "center",
    borderRadius: 10,
    flexDirection: "row",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 8,
  },
  menuLabel: { fontFamily: "Inter_500Medium", fontSize: 14.5 },
  menuSublabel: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 1 },

  dangerZone: { gap: 8 },
  deleteButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  deleteButtonText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  planActions: { flexDirection: "row", gap: 8 },
  dangerNote: { fontFamily: "Inter_400Regular", fontSize: 12.5, lineHeight: 17, maxWidth: 340 },

  modalOverlay: {
    backgroundColor: "rgba(0,0,0,0.6)",
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    padding: 20,
  },
  modalHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalTitle: { fontFamily: "Inter_700Bold", fontSize: 17 },
  modalBody: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 19 },
  fieldLabel: { fontFamily: "Inter_600SemiBold", fontSize: 11, letterSpacing: 1.2, marginTop: 6 },
  input: {
    borderRadius: 10,
    borderWidth: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalError: { fontFamily: "Inter_500Medium", fontSize: 12.5, marginTop: 2 },
  confirmDeleteButton: {
    alignItems: "center",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 8,
    paddingVertical: 13,
  },
  confirmDeleteText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 14.5 },
  cancelRow: { alignItems: "center", paddingVertical: 6 },
  cancelText: { fontFamily: "Inter_600SemiBold", fontSize: 13.5 },
});
