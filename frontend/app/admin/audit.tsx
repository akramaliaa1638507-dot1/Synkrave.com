import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type AdminAuditAction, type AdminAuditEntry } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

/**
 * Admin audit log: every change an admin made, newest first, 25 per page. Search by the admin's
 * email, the affected user's email or the reason text, and filter by kind of action. Tap a row
 * that has an affected account to open that user. The role gate lives in app/admin/_layout.tsx;
 * the real enforcement is on the backend.
 *
 * Emails are snapshots saved with each entry, so entries stay searchable after an account is
 * deleted. Those entries show the email but cannot be opened.
 */

type Filter = "all" | AdminAuditAction;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "user.update", label: "Accounts" },
  { key: "credits.grant", label: "Credits" },
  { key: "feedback.status", label: "Feedback" },
];

const ACTION_LABEL: Record<string, string> = {
  "user.update": "Account change",
  "credits.grant": "Credits granted",
  "feedback.status": "Feedback status",
};

const FIELD_LABEL: Record<string, string> = {
  tier: "tier",
  role: "role",
  disabled: "disabled",
  status: "status",
};

const PAGE_SIZE = 25;

function formatValue(value: unknown): string {
  if (value === undefined || value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** One readable line for what changed, built from the before and after snapshots. */
function describeChange(entry: AdminAuditEntry): string {
  const before = entry.beforeState ?? {};
  const after = entry.afterState ?? {};

  if (entry.action === "credits.grant") {
    return `+${formatValue(after.granted)} credits (balance ${formatValue(before.creditBalance)} → ${formatValue(after.creditBalance)})`;
  }

  const parts: string[] = [];
  for (const key of Object.keys(after)) {
    if (key === "feedbackId") continue;
    parts.push(`${FIELD_LABEL[key] ?? key}: ${formatValue(before[key])} → ${formatValue(after[key])}`);
  }
  return parts.join(", ");
}

export default function AdminAuditScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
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

  const fetchPage = useCallback(async (q: string, action: Filter, offset: number, mode: "replace" | "append") => {
    const id = ++requestId.current;
    if (mode === "replace") {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await api.admin.listAudit({
        query: q || undefined,
        action: action === "all" ? undefined : action,
        offset,
        limit: PAGE_SIZE,
      });
      if (id !== requestId.current) return; // a newer search replaced this one
      setEntries((prev) => (mode === "replace" ? result.entries : [...prev, ...result.entries]));
      setTotal(result.total);
      setHasMore(result.hasMore);
    } catch (err) {
      if (id !== requestId.current) return;
      if (mode === "replace") setError(userFacingMessage(err, "Couldn't load the audit log."));
      else toastRef.current.error("Couldn't load more", userFacingMessage(err));
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchPage(query, filter, 0, "replace");
  }, [query, filter, fetchPage]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin: Audit log</Text>
        <Pressable
          accessibilityLabel="Refresh"
          onPress={() => void fetchPage(query, filter, 0, "replace")}
          hitSlop={12}
        >
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Feather name="search" size={16} color={colors.mutedForeground} />
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Search email or reason"
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        {input.length > 0 ? (
          <Pressable onPress={() => setInput("")} hitSlop={10}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filters}>
        {FILTERS.map((item) => {
          const selected = filter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setFilter(item.key)}
              style={[
                styles.filterChip,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : "transparent",
                },
              ]}
            >
              <Text style={{ fontSize: 13, color: selected ? colors.primaryForeground : colors.foreground }}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : error ? (
        <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(entry) => entry.id}
          contentContainerStyle={{ paddingBottom: 40, gap: 10 }}
          ListHeaderComponent={
            <Text style={[styles.count, { color: colors.mutedForeground }]}>
              {total} {total === 1 ? "entry" : "entries"}
              {query ? ` matching "${query}"` : ""}
            </Text>
          }
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.mutedForeground }]}>No entries found.</Text>
          }
          ListFooterComponent={
            hasMore ? (
              <Pressable
                disabled={loadingMore}
                onPress={() => void fetchPage(query, filter, entries.length, "append")}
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
          renderItem={({ item }) => {
            const change = describeChange(item);
            const targetId = item.targetUserId;
            return (
              <Pressable
                disabled={targetId === null}
                onPress={() => {
                  if (targetId !== null) router.push({ pathname: "/admin/user", params: { id: targetId } });
                }}
                style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.topLine}>
                  <Badge label={ACTION_LABEL[item.action] ?? item.action} color={colors.primary} />
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                    {new Date(item.createdAt).toLocaleString()}
                  </Text>
                </View>

                <Text style={[styles.line, { color: colors.foreground }]}>
                  <Text style={{ color: colors.mutedForeground }}>By </Text>
                  {item.actorEmail}
                </Text>
                {item.targetEmail ? (
                  <Text style={[styles.line, { color: colors.foreground }]}>
                    <Text style={{ color: colors.mutedForeground }}>On </Text>
                    {item.targetEmail}
                    {targetId === null ? " (account deleted)" : ""}
                  </Text>
                ) : null}
                {change ? <Text style={[styles.change, { color: colors.foreground }]}>{change}</Text> : null}
                {item.reason ? (
                  <Text style={[styles.reason, { color: colors.mutedForeground }]}>Reason: {item.reason}</Text>
                ) : null}
              </Pressable>
            );
          }}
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
  title: { fontSize: 17, fontWeight: "600" },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginBottom: 12 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  filters: { flexDirection: "row", gap: 8, marginBottom: 14, flexWrap: "wrap" },
  filterChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  count: { fontSize: 12, marginBottom: 10 },
  error: { marginTop: 40, textAlign: "center" },
  empty: { textAlign: "center", marginTop: 40 },
  row: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  topLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 },
  line: { fontSize: 14 },
  change: { fontSize: 14, fontWeight: "600", marginTop: 4 },
  reason: { fontSize: 13, marginTop: 2 },
  meta: { fontSize: 12 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  moreButton: { borderWidth: 1, borderRadius: 12, minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
