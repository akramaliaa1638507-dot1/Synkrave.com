import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type AdminAiBalance } from "@/lib/api";

/**
 * Estimated AI provider balance for Admin: Stats. The provider has no balance API, so the admin
 * types each top-up and the server subtracts the cost it recorded since then. It can read high if
 * the provider charged for something we did not record, so compare it with the provider's own page
 * now and then and enter a fresh amount to correct it.
 * Same card as the website (web-frontend/components/admin/admin-ai-balance-card.tsx).
 */

const WARN_COLOR = "#F59E0B";

function usd(value: number): string {
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`;
}

export function AdminAiBalanceCard() {
  const colors = useColors();
  const [data, setData] = useState<AdminAiBalance | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await api.admin.getAiBalance();
      if (id !== requestId.current) return;
      setData(result);
    } catch (error) {
      if (id !== requestId.current) return;
      setLoadError(userFacingMessage(error, "Couldn't load the balance."));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const parsed = Number(amount.replace(",", "."));
  const valid = amount.trim() !== "" && Number.isFinite(parsed) && parsed > 0;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.admin.addAiTopup({ amountUsd: parsed });
      setAmount("");
      setEditing(false);
      await load();
    } catch (error) {
      setSaveError(userFacingMessage(error, "Couldn't save."));
    } finally {
      setSaving(false);
    }
  };

  const low = data !== null && data.configured && ((data.daysLeft ?? 99) < 7 || (data.remainingUsd ?? 99) < 10);
  const percent =
    data !== null && data.configured && (data.topUpUsd ?? 0) > 0
      ? Math.max(0, Math.min(100, ((data.remainingUsd ?? 0) / (data.topUpUsd ?? 1)) * 100))
      : 0;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.heading, { color: colors.foreground }]}>AI balance (estimate)</Text>

      {loading && data === null ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

      {loadError !== null && data === null ? (
        <View style={styles.gap}>
          <Text style={[styles.note, { color: colors.destructive }]}>Couldn't load the balance. {loadError}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} hitSlop={8}>
            <Text style={[styles.link, { color: colors.primary }]}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {data !== null && !data.configured ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          No top-up entered yet. Enter what you loaded on the AI provider and this card will show what is left. Spent in
          the last 7 days: {usd(data.spent7Usd)}.
        </Text>
      ) : null}

      {data !== null && data.configured ? (
        <>
          <Text style={[styles.big, { color: colors.foreground }]}>{usd(data.remainingUsd ?? 0)}</Text>
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            Topped up {usd(data.topUpUsd ?? 0)} on {new Date(data.toppedUpAt ?? "").toLocaleDateString()}. Spent since then:{" "}
            {usd(data.spentSinceUsd ?? 0)}
          </Text>
          <View
            accessibilityLabel={`${Math.round(percent)} percent of the top-up left`}
            style={[styles.bar, { backgroundColor: colors.accent }]}
          >
            <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${percent}%` }]} />
          </View>
          <Text style={[styles.note, { color: low ? WARN_COLOR : colors.mutedForeground, fontFamily: low ? "Inter_500Medium" : "Inter_400Regular" }]}>
            {data.daysLeft === null || data.daysLeft === undefined
              ? "Nothing spent in the last 7 days, so there is no days-left figure."
              : `About ${data.daysLeft} days left at the 7-day rate (${usd(data.dailyRateUsd)} a day).`}
          </Text>
        </>
      ) : null}

      {data !== null ? (
        editing ? (
          <View style={styles.gap}>
            <Text style={[styles.small, { color: colors.mutedForeground }]}>
              Balance you now have on the AI provider, in dollars
            </Text>
            <TextInput
              accessibilityLabel="Balance you now have on the AI provider, in dollars"
              editable={!saving}
              inputMode="decimal"
              keyboardType="decimal-pad"
              onChangeText={setAmount}
              placeholder="50.00"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { color: colors.foreground, borderColor: colors.input, backgroundColor: colors.background }]}
              value={amount}
            />
            {saveError !== null ? (
              <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.destructive }]}>
                Couldn't save. {saveError}
              </Text>
            ) : null}
            <View style={styles.buttons}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !valid || saving, busy: saving }}
                disabled={!valid || saving}
                onPress={() => void save()}
                style={[styles.solid, { backgroundColor: colors.primary, opacity: !valid || saving ? 0.5 : 1 }]}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Save</Text>
                )}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={() => {
                  setEditing(false);
                  setSaveError(null);
                }}
                style={[styles.outline, { borderColor: colors.border, opacity: saving ? 0.5 : 1 }]}
              >
                <Text style={[styles.buttonText, { color: colors.foreground }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setEditing(true)}
            style={[styles.outline, styles.start, { borderColor: colors.border }]}
          >
            <Text style={[styles.buttonText, { color: colors.foreground }]}>
              {data.configured ? "Enter a new top-up" : "Enter top-up"}
            </Text>
          </Pressable>
        )
      ) : null}

      <Text style={[styles.small, { color: colors.mutedForeground }]}>
        The provider has no balance API, so this is an estimate: your last entered amount minus the cost recorded since. Helper
        chat and anything else we do not record is not counted, so it can read high. You get an email when it falls below $10 or
        under 7 days left, repeated every 3 days until you enter a new top-up.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, gap: 8, padding: 14 },
  heading: { fontFamily: "Inter_700Bold", fontSize: 15, marginBottom: 2 },
  spinner: { marginVertical: 12 },
  gap: { gap: 8 },
  big: { fontFamily: "Inter_700Bold", fontSize: 30 },
  note: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 },
  small: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 17 },
  link: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  bar: { borderRadius: 4, height: 8, overflow: "hidden" },
  barFill: { borderRadius: 4, height: 8 },
  input: { borderRadius: 10, borderWidth: 1, fontFamily: "Inter_400Regular", fontSize: 15, minHeight: 44, paddingHorizontal: 12 },
  buttons: { flexDirection: "row", gap: 8 },
  solid: { alignItems: "center", borderRadius: 10, justifyContent: "center", minHeight: 44, paddingHorizontal: 20 },
  outline: { alignItems: "center", borderRadius: 10, borderWidth: 1, justifyContent: "center", minHeight: 44, paddingHorizontal: 20 },
  start: { alignSelf: "flex-start" },
  buttonText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
});
