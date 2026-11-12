import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type AdminFeedbackRow, type FeedbackStatus } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

/**
 * Admin feedback inbox: what people sent from the Account screen, newest first, 25 per page.
 * Filter by status (starts on "new") and move each message between new, reviewed and archived.
 * The role gate lives in app/admin/_layout.tsx; the real enforcement is on the backend.
 *
 * The server adds the sender's email to each row. It is empty when the sender has since deleted
 * their account, because the server clears the link to the account on deletion.
 */

type FeedbackRow = AdminFeedbackRow & { userEmail: string | null };
type Filter = "all" | FeedbackStatus;

const FILTERS: Filter[] = ["new", "reviewed", "archived", "all"];
const STATUSES: FeedbackStatus[] = ["new", "reviewed", "archived"];
const PAGE_SIZE = 25;

const ACTION_LABEL: Record<FeedbackStatus, string> = {
  new: "Mark as new",
  reviewed: "Mark reviewed",
  archived: "Archive",
};

export default function AdminFeedbackScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [filter, setFilter] = useState<Filter>("new");
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestId = useRef(0);

  const fetchPage = useCallback(async (status: Filter, cursor: string | null, mode: "replace" | "append") => {
    const id = ++requestId.current;
    if (mode === "replace") {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await api.admin.listFeedback({
        status: status === "all" ? undefined : status,
        cursor: cursor ?? undefined,
        limit: PAGE_SIZE,
      });
      if (id !== requestId.current) return; // a newer request replaced this one
      const incoming = result.feedback as FeedbackRow[];
      setRows((prev) => (mode === "replace" ? incoming : [...prev, ...incoming]));
      setNextCursor(result.nextCursor);
    } catch (err) {
      if (id !== requestId.current) return;
      if (mode === "replace") setError(userFacingMessage(err, "Couldn't load feedback."));
      else toastRef.current.error("Couldn't load more", userFacingMessage(err));
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchPage(filter, null, "replace");
  }, [filter, fetchPage]);

  const changeStatus = async (row: FeedbackRow, status: FeedbackStatus) => {
    setBusyId(row.id);
    try {
      await api.admin.updateFeedbackStatus(row.id, status);
      // Update the list here instead of reading the server's answer back: that answer has no email.
      setRows((prev) =>
        filter !== "all" && status !== filter
          ? prev.filter((item) => item.id !== row.id)
          : prev.map((item) => (item.id === row.id ? { ...item, status } : item)),
      );
      toastRef.current.success("Saved", `Marked ${status}.`);
    } catch (err) {
      toastRef.current.error("Couldn't save", userFacingMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const ratingColor = (rating: number) =>
    rating >= 4 ? colors.primary : rating === 3 ? colors.mutedForeground : colors.destructive;

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin: Feedback</Text>
        <Pressable onPress={() => void fetchPage(filter, null, "replace")} hitSlop={12}>
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <View style={styles.filters}>
        {FILTERS.map((item) => {
          const selected = filter === item;
          return (
            <Pressable
              key={item}
              onPress={() => setFilter(item)}
              style={[
                styles.filterChip,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : "transparent",
                },
              ]}
            >
              <Text style={{ fontSize: 13, color: selected ? colors.primaryForeground : colors.foreground }}>{item}</Text>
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
          data={rows}
          keyExtractor={(row) => row.id}
          contentContainerStyle={{ paddingBottom: 40, gap: 10 }}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: colors.mutedForeground }]}>No feedback here yet.</Text>
          }
          ListFooterComponent={
            nextCursor ? (
              <Pressable
                disabled={loadingMore}
                onPress={() => void fetchPage(filter, nextCursor, "append")}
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
            <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.badges}>
                <Badge label={`${item.rating}/5`} color={ratingColor(item.rating)} />
                <Badge label={item.tierAtSubmission} color={colors.mutedForeground} />
                <Badge label={item.status} color={item.status === "new" ? colors.primary : colors.mutedForeground} />
              </View>

              <Text numberOfLines={1} style={[styles.email, { color: colors.foreground }]}>
                {item.userEmail ?? "Account deleted"}
              </Text>
              <Text style={[styles.comment, { color: item.comment ? colors.foreground : colors.mutedForeground }]}>
                {item.comment ?? "No comment."}
              </Text>
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                {new Date(item.createdAt).toLocaleString()}
              </Text>

              <View style={styles.actions}>
                {STATUSES.filter((status) => status !== item.status).map((status) => (
                  <Pressable
                    key={status}
                    disabled={busyId === item.id}
                    onPress={() => void changeStatus(item, status)}
                    style={[styles.action, { borderColor: colors.border, opacity: busyId === item.id ? 0.4 : 1 }]}
                  >
                    <Text style={{ fontSize: 12.5, color: colors.foreground }}>{ACTION_LABEL[status]}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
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
  title: { fontSize: 17, fontWeight: "600" },
  filters: { flexDirection: "row", gap: 8, marginBottom: 14, flexWrap: "wrap" },
  filterChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  error: { marginTop: 40, textAlign: "center" },
  empty: { textAlign: "center", marginTop: 40 },
  row: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  email: { fontSize: 14, fontWeight: "600", marginTop: 4 },
  comment: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12 },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 6 },
  action: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  moreButton: { borderWidth: 1, borderRadius: 12, minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
