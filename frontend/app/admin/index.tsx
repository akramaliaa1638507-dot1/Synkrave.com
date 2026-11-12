import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type AdminUserRow } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

/**
 * Admin users list: search by email or name, newest first, 25 per page. Tap a row for the
 * detail screen, where every change is made (and audited). The icons at the top open the usage
 * stats, the failed generations, the feedback inbox and the audit log. The role gate lives in
 * app/admin/_layout.tsx; the real enforcement is on the backend.
 */

const PAGE_SIZE = 25;

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : "never";
}

export default function AdminUsersScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [input, setInput] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const fetchPage = useCallback(async (q: string, offset: number, mode: "replace" | "append") => {
    const id = ++requestId.current;
    if (mode === "replace") {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await api.admin.listUsers({ query: q || undefined, offset, limit: PAGE_SIZE });
      if (id !== requestId.current) return; // a newer search replaced this one
      setUsers((prev) => (mode === "replace" ? result.users : [...prev, ...result.users]));
      setTotal(result.total);
      setHasMore(result.hasMore);
    } catch (err) {
      if (id !== requestId.current) return;
      if (mode === "replace") setError(userFacingMessage(err, "Couldn't load users."));
      else toastRef.current.error("Couldn't load more", userFacingMessage(err));
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchPage(query, 0, "replace");
  }, [query, fetchPage]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin: Users</Text>
        <View style={styles.headerActions}>
          <Pressable accessibilityLabel="Usage stats" onPress={() => router.push("/admin/stats")} hitSlop={12}>
            <Feather name="bar-chart-2" size={20} color={colors.foreground} />
          </Pressable>
          <Pressable accessibilityLabel="Failed generations" onPress={() => router.push("/admin/failures")} hitSlop={12}>
            <Feather name="alert-triangle" size={20} color={colors.foreground} />
          </Pressable>
          <Pressable accessibilityLabel="Feedback inbox" onPress={() => router.push("/admin/feedback")} hitSlop={12}>
            <Feather name="message-square" size={20} color={colors.foreground} />
          </Pressable>
          <Pressable accessibilityLabel="Audit log" onPress={() => router.push("/admin/audit")} hitSlop={12}>
            <Feather name="list" size={20} color={colors.foreground} />
          </Pressable>
          <Pressable accessibilityLabel="Refresh" onPress={() => void fetchPage(query, 0, "replace")} hitSlop={12}>
            <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: searchFocused ? colors.primary : colors.border }]}>
        <Feather name="search" size={16} color={colors.mutedForeground} />
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Search by email or name"
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        {input.length > 0 ? (
          <Pressable onPress={() => setInput("")} hitSlop={10}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : error ? (
        <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(row) => row.id}
          contentContainerStyle={{ paddingBottom: 40, gap: 10 }}
          ListHeaderComponent={
            <Text style={[styles.count, { color: colors.mutedForeground }]}>
              {total} {total === 1 ? "user" : "users"}
              {query ? ` matching "${query}"` : ""}
            </Text>
          }
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.mutedForeground }]}>No users found.</Text>
          }
          ListFooterComponent={
            hasMore ? (
              <Pressable
                disabled={loadingMore}
                onPress={() => void fetchPage(query, users.length, "append")}
                style={[styles.moreButton, { borderColor: colors.border }]}
              >
                {loadingMore ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>Load more</Text>
                )}
              </Pressable>
            ) : null
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: "/admin/user", params: { id: item.id } })}
              style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.email, { color: colors.foreground }]}>
                  {item.email}
                </Text>
                <Text numberOfLines={1} style={[styles.meta, { color: colors.mutedForeground }]}>
                  {item.displayName ? `${item.displayName} · ` : ""}
                  joined {formatDate(item.createdAt)} · last login {formatDate(item.lastLoginAt)}
                </Text>
                <View style={styles.badges}>
                  <Badge label={item.tier} color={colors.primary} />
                  {item.role === "admin" ? <Badge label="admin" color="#F5B84B" /> : null}
                  {item.disabledAt ? <Badge label="disabled" color={colors.destructive} /> : null}
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={{ fontSize: 11, color }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  title: { fontSize: 17, fontWeight: "600" },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginBottom: 12 },
  // On the web the browser draws its own white focus rectangle inside the input. It is turned off here
  // and the outer search box shows the focus state instead (see searchFocused above).
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    paddingVertical: 8,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  count: { fontSize: 12, marginBottom: 10 },
  error: { marginTop: 40, textAlign: "center" },
  empty: { textAlign: "center", marginTop: 40 },
  row: { borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  email: { fontSize: 14, fontWeight: "600" },
  meta: { fontSize: 12, marginTop: 2 },
  badges: { flexDirection: "row", gap: 6, marginTop: 8, flexWrap: "wrap" },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  moreButton: { borderWidth: 1, borderRadius: 12, minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
