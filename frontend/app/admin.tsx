import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useSignedInUser } from "@/lib/session";
import { api, isApiError, userFacingMessage, type AdminUserRow, type MembershipTier } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

/**
 * Admin-only screen. The backend re-checks role === "admin" on every request in
 * src/routes/admin.ts, so a non-admin here just sees 403s rather than any real data —
 * but we still gate the screen itself so a normal user never sees admin controls.
 */

const TIERS: MembershipTier[] = ["free", "starter", "growth", "elite", "enterprise"];

export default function AdminScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const user = useSignedInUser();

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.admin.listUsers({ limit: 50 });
      setUsers(result.users);
    } catch (err) {
      setError(userFacingMessage(err, "Couldn't load users."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (user.role !== "admin") {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.foreground }}>You don't have access to this page.</Text>
      </View>
    );
  }

  const setTier = async (row: AdminUserRow, tier: MembershipTier) => {
    setBusyUserId(row.id);
    try {
      const { user: updated } = await api.admin.updateUser(row.id, { tier });
      setUsers((prev) => prev.map((u) => (u.id === row.id ? { ...u, tier: updated.tier } : u)));
      toast.success("Updated", `${row.email} is now on ${tier}.`);
    } catch (err) {
      toast.error("Couldn't update", userFacingMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const toggleDisabled = async (row: AdminUserRow) => {
    setBusyUserId(row.id);
    try {
      const disabled = row.disabledAt === null;
      const { user: updated } = await api.admin.updateUser(row.id, { disabled });
      setUsers((prev) => prev.map((u) => (u.id === row.id ? { ...u, disabledAt: updated.disabledAt } : u)));
      toast.success(disabled ? "Account disabled" : "Account re-enabled", row.email);
    } catch (err) {
      toast.error("Couldn't update", userFacingMessage(err));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin — Users</Text>
        <Pressable onPress={load} hitSlop={12}>
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : error ? (
        <Text style={[styles.error, { color: colors.destructive ?? "#ef4444" }]}>{error}</Text>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(row) => row.id}
          contentContainerStyle={{ paddingBottom: 40, gap: 10 }}
          renderItem={({ item }) => (
            <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.email, { color: colors.foreground }]}>
                  {item.email}
                </Text>
                <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                  {item.tier} · {item.role}
                  {item.disabledAt ? " · disabled" : ""}
                </Text>
              </View>

              <View style={styles.actions}>
                {TIERS.map((tier) => (
                  <Pressable
                    key={tier}
                    disabled={busyUserId === item.id || item.tier === tier}
                    onPress={() => setTier(item, tier)}
                    style={[
                      styles.tierChip,
                      {
                        borderColor: colors.border,
                        opacity: item.tier === tier ? 1 : 0.5,
                        backgroundColor: item.tier === tier ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        color: item.tier === tier ? colors.background : colors.mutedForeground,
                      }}
                    >
                      {tier}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  disabled={busyUserId === item.id}
                  onPress={() => toggleDisabled(item)}
                  style={[styles.tierChip, { borderColor: colors.border }]}
                >
                  <Text style={{ fontSize: 11, color: item.disabledAt ? "#22c55e" : "#ef4444" }}>
                    {item.disabledAt ? "enable" : "disable"}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  title: { fontSize: 17, fontWeight: "600" },
  error: { marginTop: 40, textAlign: "center" },
  row: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: "column",
    gap: 8,
  },
  email: { fontSize: 14, fontWeight: "500" },
  meta: { fontSize: 12, marginTop: 2 },
  actions: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  tierChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
