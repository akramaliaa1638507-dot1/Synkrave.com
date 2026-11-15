import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { AdminAiBalanceCard } from "@/components/AdminAiBalanceCard";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type AdminStats } from "@/lib/api";

/**
 * Admin usage numbers: users, generations over the last 30 days, projects and feedback.
 * No revenue yet. "Active (7 days)" counts last sign-ins, so someone who stays signed in is
 * undercounted. AI cost only includes generations that recorded one. The role gate lives in
 * app/admin/_layout.tsx; the real enforcement is on the backend.
 */

const TIERS = ["free", "starter", "pro", "elite", "enterprise"];

function usd(value: number): string {
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`;
}

export default function AdminStatsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.admin.getStats();
      if (id !== requestId.current) return;
      setStats(result);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(userFacingMessage(err, "Couldn't load stats."));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const failureRate =
    stats && stats.generations.last30 > 0
      ? `${Math.round((stats.generations.failed30 / stats.generations.last30) * 1000) / 10}%`
      : "n/a";

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 12 }]}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>Admin: Stats</Text>
        <Pressable accessibilityLabel="Refresh" onPress={() => void load()} hitSlop={12}>
          <Feather name="refresh-cw" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {loading && !stats ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
      ) : error || !stats ? (
        <Text style={[styles.error, { color: colors.destructive }]}>{error ?? "No data."}</Text>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 48, gap: 12 }}>
          <AdminAiBalanceCard />

          <Card>
            <Heading text="Users" />
            <Fact label="Total" value={String(stats.users.total)} />
            <Fact label="New (7 days)" value={String(stats.users.new7)} />
            <Fact label="New (30 days)" value={String(stats.users.new30)} />
            <Fact label="Signed in (7 days)" value={String(stats.users.active7)} />
            <Fact label="Disabled" value={String(stats.users.disabled)} />
            <Text style={[styles.sub, { color: colors.mutedForeground }]}>By plan</Text>
            {TIERS.map((tier) => (
              <Fact key={tier} label={tier} value={String(stats.users.byTier[tier] ?? 0)} />
            ))}
          </Card>

          <Card>
            <Heading text="Generations (last 30 days)" />
            <Fact label="Last 7 days" value={String(stats.generations.last7)} />
            <Fact label="Last 30 days" value={String(stats.generations.last30)} />
            <Fact label="Completed" value={String(stats.generations.completed30)} />
            <Fact label="Failed" value={`${stats.generations.failed30} (${failureRate})`} />
            <Fact label="Pending" value={String(stats.generations.pending30)} />
            <Fact label="AI cost, 7 days" value={usd(stats.generations.costUsd7)} />
            <Fact label="AI cost, 30 days" value={usd(stats.generations.costUsd30)} />
            {stats.generations.discardedPreviews !== undefined ? (
              <>
                <Fact
                  label="Discarded previews, 30 days"
                  value={`${stats.generations.discardedPreviews.last30} previews, ${usd(stats.generations.discardedPreviews.costUsd30)}`}
                />
                <Fact
                  label="Total AI cost, 30 days"
                  value={usd(stats.generations.costUsd30 + stats.generations.discardedPreviews.costUsd30)}
                />
              </>
            ) : null}
            <Text style={[styles.sub, { color: colors.mutedForeground }]}>Top models</Text>
            {stats.generations.topModels.length === 0 ? (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>No generations yet.</Text>
            ) : (
              stats.generations.topModels.map((row) => (
                <Fact key={row.model} label={row.model} value={`${row.count} runs, ${usd(row.costUsd)}`} />
              ))
            )}
          </Card>

          <Card>
            <Heading text="Projects" />
            <Fact label="Total" value={String(stats.projects.total)} />
            <Fact label="New (7 days)" value={String(stats.projects.new7)} />
          </Card>

          <Card>
            <Heading text="Feedback" />
            <Fact label="Total" value={String(stats.feedback.total)} />
            <Fact label="Not yet reviewed" value={String(stats.feedback.unread)} />
            <Fact
              label="Average rating"
              value={stats.feedback.total > 0 ? `${stats.feedback.averageRating} / 5` : "none yet"}
            />
          </Card>

          <Text style={[styles.footnote, { color: colors.mutedForeground }]}>
            Updated {new Date(stats.generatedAt).toLocaleString()}. No revenue figures yet. "Signed in" counts last
            sign-ins only, and AI cost only includes generations that recorded one, so both can read low.
          </Text>
        </ScrollView>
      )}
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
      <Text style={{ color: colors.mutedForeground, fontSize: 13, flexShrink: 1 }}>{label}</Text>
      <Text style={{ color: colors.foreground, fontSize: 13, textAlign: "right" }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "600" },
  error: { marginTop: 40, textAlign: "center" },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  heading: { fontSize: 15, fontWeight: "700", marginBottom: 2 },
  sub: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 8 },
  muted: { fontSize: 13 },
  factRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  footnote: { fontSize: 12, lineHeight: 17, marginTop: 4 },
});
