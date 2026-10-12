import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useSignedInUser } from "@/lib/session";
import {
  api,
  userFacingMessage,
  type AdminUpdateUserInput,
  type AdminUserDetail,
  type MembershipTier,
} from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { ReasonModal } from "@/components/admin/ReasonModal";
import { CreditsModal } from "@/components/admin/CreditsModal";

/**
 * One user (opened as /admin/user?id=<uuid>): facts, usage, subscription, and the things an admin can change (plan,
 * access, role, credits). Every change asks for a reason first, so the reason is always sent and
 * stored in the audit log. The server also refuses to edit your own account and to remove
 * the last active admin.
 */

const TIERS: MembershipTier[] = ["free", "starter", "pro", "elite", "enterprise"];

type Change = Omit<AdminUpdateUserInput, "reason">;

interface Pending {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  change: Change;
  success: string;
}

function formatDateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "never";
}

function describeChange(
  action: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): string {
  if (!after) return "";
  if (action === "credits.grant") {
    const granted = Number(after.granted);
    if (Number.isFinite(granted)) {
      return `Granted ${granted} ${granted === 1 ? "credit" : "credits"} (balance ${String(before?.creditBalance ?? 0)} → ${String(after.creditBalance ?? "?")})`;
    }
  }
  return Object.keys(after)
    .map((key) => `${key}: ${String(before?.[key] ?? "none")} → ${String(after[key])}`)
    .join(", ");
}

export default function AdminUserScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const me = useSignedInUser();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [granting, setGranting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      setDetail(await api.admin.getUser(id));
    } catch (err) {
      setError(userFacingMessage(err, "Couldn't load this user."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirm = async (reason: string) => {
    if (!pending || !id) return;
    setSaving(true);
    try {
      await api.admin.updateUser(id, { ...pending.change, reason });
      toastRef.current.success("Saved", pending.success);
      setPending(null);
      await load();
    } catch (err) {
      toastRef.current.error("Couldn't save", userFacingMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const grantCredits = async (amount: number, reason: string) => {
    if (!id) return;
    setGranting(true);
    try {
      const result = await api.admin.grantCredits(id, { amount, reason });
      toastRef.current.success("Credits granted", `Added ${result.granted}. Balance is now ${result.creditBalance}.`);
      setCreditsOpen(false);
      await load();
    } catch (err) {
      toastRef.current.error("Couldn't grant credits", userFacingMessage(err));
    } finally {
      setGranting(false);
    }
  };

  const user = detail?.user;
  const isSelf = user?.id === me.id;
  const disabled = user ? user.disabledAt !== null : false;

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>User</Text>
        <Pressable onPress={() => void load()} hitSlop={12}>
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {loading && !detail ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : error || !detail || !user ? (
        <Text style={[styles.error, { color: colors.destructive }]}>{error ?? "User not found."}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 48, gap: 12 }}>
          <Card>
            <Text style={[styles.email, { color: colors.foreground }]}>{user.email}</Text>
            {user.displayName ? <Text style={[styles.muted, { color: colors.mutedForeground }]}>{user.displayName}</Text> : null}
            <Fact label="Plan" value={user.tier} />
            <Fact label="Role" value={user.role} />
            <Fact label="Status" value={disabled ? `Disabled ${formatDateTime(user.disabledAt)}` : "Active"} />
            <Fact
              label="Sign-in"
              value={[user.hasPassword ? "password" : null, user.hasGoogle ? "Google" : null].filter(Boolean).join(" + ") || "none"}
            />
            <Fact label="Email verified" value={user.emailVerifiedAt ? formatDateTime(user.emailVerifiedAt) : "no"} />
            <Fact label="Joined" value={formatDateTime(user.createdAt)} />
            <Fact label="Last login" value={formatDateTime(user.lastLoginAt)} />
          </Card>

          <Card>
            <Heading text="Usage" />
            <Fact label="Projects" value={String(detail.usage.projects)} />
            <Fact label="Generations" value={String(detail.usage.generations)} />
            <Fact label="Credits left" value={String(detail.usage.creditBalance)} />
          </Card>

          <Card>
            <Heading text="Subscription" />
            {detail.subscription ? (
              <>
                <Fact label="Status" value={`${detail.subscription.status}${detail.subscription.cancelled ? " (cancelled)" : ""}`} />
                <Fact label="Plan" value={`${detail.subscription.tier}, ${detail.subscription.billingInterval}`} />
                <Fact label="Renews" value={detail.subscription.renewsAt ? formatDateTime(detail.subscription.renewsAt) : "n/a"} />
                <Fact label="Ends" value={detail.subscription.endsAt ? formatDateTime(detail.subscription.endsAt) : "n/a"} />
              </>
            ) : (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>No subscription on record.</Text>
            )}
          </Card>

          <Card>
            <Heading text="Controls" />
            {isSelf ? (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>
                This is your own account. The server does not allow changing it here. Use a second admin account.
              </Text>
            ) : (
              <>
                <Text style={[styles.sub, { color: colors.mutedForeground }]}>Change plan</Text>
                <View style={styles.chips}>
                  {TIERS.map((tier) => (
                    <Pressable
                      key={tier}
                      disabled={user.tier === tier}
                      onPress={() =>
                        setPending({
                          title: `Move to ${tier}?`,
                          message: `Changes the plan from ${user.tier} to ${tier}. It does not grant or remove credits, and a later Lemon Squeezy update can overwrite it.`,
                          confirmLabel: "Change plan",
                          change: { tier },
                          success: `${user.email} is now on ${tier}.`,
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          borderColor: colors.border,
                          backgroundColor: user.tier === tier ? colors.primary : "transparent",
                          opacity: user.tier === tier ? 1 : 0.8,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, color: user.tier === tier ? colors.primaryForeground : colors.foreground }}>{tier}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={[styles.sub, { color: colors.mutedForeground, marginTop: 16 }]}>Credits</Text>
                <ActionButton label="Grant credits" color={colors.primary} onPress={() => setCreditsOpen(true)} />

                <Text style={[styles.sub, { color: colors.mutedForeground, marginTop: 16 }]}>Access</Text>
                <ActionButton
                  label={disabled ? "Re-enable account" : "Disable account"}
                  color={disabled ? colors.primary : colors.destructive}
                  onPress={() =>
                    setPending({
                      title: disabled ? "Re-enable this account?" : "Disable this account?",
                      message: disabled
                        ? "They will be able to sign in again."
                        : "They will be signed out and unable to sign in until you re-enable the account.",
                      confirmLabel: disabled ? "Re-enable" : "Disable",
                      destructive: !disabled,
                      change: { disabled: !disabled },
                      success: disabled ? `${user.email} can sign in again.` : `${user.email} is disabled.`,
                    })
                  }
                />

                <Text style={[styles.sub, { color: colors.mutedForeground, marginTop: 16 }]}>Role</Text>
                <ActionButton
                  label={user.role === "admin" ? "Remove admin role" : "Make admin"}
                  color={user.role === "admin" ? colors.destructive : "#F5B84B"}
                  onPress={() =>
                    setPending({
                      title: user.role === "admin" ? "Remove admin role?" : "Make this person an admin?",
                      message:
                        user.role === "admin"
                          ? "They will lose access to the admin panel immediately. The server refuses this if they are the only active admin."
                          : "Admins can see every user and change plans and access. Only do this for someone you fully trust.",
                      confirmLabel: user.role === "admin" ? "Remove admin" : "Make admin",
                      destructive: true,
                      change: { role: user.role === "admin" ? "user" : "admin" },
                      success: user.role === "admin" ? `${user.email} is no longer an admin.` : `${user.email} is now an admin.`,
                    })
                  }
                />
              </>
            )}
          </Card>

          <Card>
            <Heading text="Recent admin actions" />
            {detail.recentActions.length === 0 ? (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>Nothing yet.</Text>
            ) : (
              detail.recentActions.map((entry) => (
                <View key={entry.id} style={[styles.logRow, { borderTopColor: colors.border }]}>
                  <Text style={{ color: colors.foreground, fontSize: 13 }}>
                    {describeChange(entry.action, entry.beforeState, entry.afterState) || entry.action}
                  </Text>
                  {entry.reason ? <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 2 }}>Reason: {entry.reason}</Text> : null}
                  <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 2 }}>
                    {entry.actorEmail} · {formatDateTime(entry.createdAt)}
                  </Text>
                </View>
              ))
            )}
          </Card>
        </ScrollView>
      )}

      <ReasonModal
        visible={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        destructive={pending?.destructive}
        busy={saving}
        onCancel={() => setPending(null)}
        onConfirm={(reason) => void confirm(reason)}
      />

      <CreditsModal
        visible={creditsOpen}
        email={user?.email ?? ""}
        busy={granting}
        onCancel={() => setCreditsOpen(false)}
        onConfirm={(amount, reason) => void grantCredits(amount, reason)}
      />
    </View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>;
}

function Heading({ text }: { text: string }) {
  const colors = useColors();
  return <Text style={[styles.heading, { color: colors.foreground }]}>{text}</Text>;
}

function Fact({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.factRow}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.foreground, fontSize: 13, flexShrink: 1, textAlign: "right" }}>{value}</Text>
    </View>
  );
}

function ActionButton({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.action, { borderColor: color }]}>
      <Text style={{ color, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "600" },
  error: { marginTop: 40, textAlign: "center" },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  email: { fontSize: 16, fontWeight: "700" },
  muted: { fontSize: 13, lineHeight: 19 },
  heading: { fontSize: 15, fontWeight: "700", marginBottom: 2 },
  sub: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6 },
  factRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  action: { borderWidth: 1, borderRadius: 10, minHeight: 44, alignItems: "center", justifyContent: "center" },
  logRow: { borderTopWidth: 1, paddingTop: 8, marginTop: 4 },
});
