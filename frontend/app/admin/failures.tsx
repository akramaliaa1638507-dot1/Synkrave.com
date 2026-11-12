import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { userFacingMessage } from "@/lib/api";
import { getAdminFailures, type AdminFailure } from "@/lib/adminFailuresApi";
import { useToast } from "@/components/ui/Toast";

/**
 * Admin "Failed generations": newest failed runs first, 20 per page, each with the real reason the
 * server saved (error_detail). Runs that failed before that column existed show "No detail saved".
 * The role gate lives in app/admin/_layout.tsx; the real enforcement is on the backend.
 */

/** A plain-words hint for the most common causes. The raw detail is always shown below it. */
function hintFor(detail: string | null): string | null {
  if (detail === null) return null;
  const text = detail.toLowerCase();
  if (text.includes("credit balance")) return "The AI provider account is out of credits. Top it up in the provider's billing page.";
  if (text.includes("upstream 401") || text.includes("authentication")) return "The AI provider rejected the API key.";
  if (text.includes("upstream 429") || text.includes("rate_limit")) return "The AI provider is rate-limiting requests.";
  if (text.includes("upstream 404") || text.includes("not_found")) return "The model name may be wrong or not available to this account.";
  if (text.includes("upstream 529") || text.includes("overloaded")) return "The AI provider is overloaded. Try again later.";
  return null;
}

export default function AdminFailuresScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [rows, setRows] = useState<AdminFailure[]>([]);
  const [counts, setCounts] = useState({ last24h: 0, last7d: 0 });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fetchPage = useCallback(async (cursor: string | null, mode: "replace" | "append") => {
    const id = ++requestId.current;
    if (mode === "replace") {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await getAdminFailures({ cursor });
      if (id !== requestId.current) return;
      setRows((prev) => (mode === "replace" ? result.failures : [...prev, ...result.failures]));
      setCounts(result.counts);
      setNextCursor(result.nextCursor);
    } catch (err) {
      if (id !== requestId.current) return;
      if (mode === "replace") setError(userFacingMessage(err, "Couldn't load failures."));
      else toastRef.current.error("Couldn't load more", userFacingMessage(err));
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchPage(null, "replace");
  }, [fetchPage]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin: Failed runs</Text>
        <Pressable accessibilityLabel="Refresh" onPress={() => void fetchPage(null, "replace")} hitSlop={12}>
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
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
          ListHeaderComponent={
            <Text style={[styles.counts, { color: colors.mutedForeground }]}>
              Failed in the last 24 hours: {counts.last24h}. Last 7 days: {counts.last7d}.
            </Text>
          }
          ListEmptyComponent={<Text style={[styles.empty, { color: colors.mutedForeground }]}>No failed runs.</Text>}
          ListFooterComponent={
            nextCursor ? (
              <Pressable
                onPress={() => void fetchPage(nextCursor, "append")}
                disabled={loadingMore}
                style={[styles.moreButton, { borderColor: colors.border }]}
              >
                {loadingMore ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Text style={{ color: colors.foreground }}>Load more</Text>
                )}
              </Pressable>
            ) : null
          }
          renderItem={({ item }) => {
            const hint = hintFor(item.errorDetail);
            return (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                  {new Date(item.createdAt).toLocaleString()}
                </Text>
                <Text style={{ color: colors.foreground, fontSize: 13 }}>
                  {item.userEmail ?? "deleted account"} ({item.tier})
                </Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                  {item.model ?? "no model"} · {item.templateId ?? "custom prompt"} · {item.runCost} run(s)
                </Text>
                {hint ? <Text style={{ color: colors.primary, fontSize: 13, fontWeight: "600" }}>{hint}</Text> : null}
                <Text selectable style={{ color: colors.destructive, fontSize: 12, lineHeight: 17 }}>
                  {item.errorDetail ?? "No detail saved"}
                </Text>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "600" },
  error: { marginTop: 40, textAlign: "center" },
  counts: { fontSize: 13, marginBottom: 10 },
  empty: { marginTop: 40, textAlign: "center" },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  moreButton: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 4 },
});
