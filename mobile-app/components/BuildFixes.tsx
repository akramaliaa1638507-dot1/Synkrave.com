import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { userFacingMessage } from "@/lib/api";
import { decideFix, fetchFixes, proposeFix, type Fix, type FixStatus } from "@/lib/buildApi";

const MAX_CHARS = 1000;
const STATUS_LABEL: Record<FixStatus, string> = {
  proposed: "Waiting for you",
  accepted: "Applied",
  rejected: "Rejected",
  undone: "Undone",
  failed: "Couldn't be made",
};
const ACTION_LABEL = { created: "Added", changed: "Changed", deleted: "Removed" } as const;

/** The accepted fix that Undo would take back: the one decided last. */
function newestAcceptedId(fixes: Fix[]): string | null {
  const accepted = fixes.filter((f) => f.status === "accepted" && f.decidedAt !== null);
  accepted.sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  return accepted[0]?.id ?? null;
}

/** Chat fixes of one finished build. onFilesChanged runs after Accept or Undo. */
export function BuildFixes({ jobId, onFilesChanged }: { jobId: string; onFilesChanged: () => void }) {
  const colors = useColors();
  const [fixes, setFixes] = useState<Fix[]>([]);
  const [left, setLeft] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const data = await fetchFixes(jobId);
    setFixes(data.fixes);
    setLeft(data.fixesLeft);
  }, [jobId]);

  useEffect(() => {
    load().catch((e) => setError(userFacingMessage(e)));
  }, [load]);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(userFacingMessage(e));
    }
    // Reload even after a failure: the server may have saved the fix before the answer was lost.
    await load().catch(() => {});
    setBusy(false);
  };

  const send = () => {
    const instruction = value.trim();
    if (instruction === "") return;
    void run(async () => {
      await proposeFix(jobId, instruction);
      setValue("");
    });
  };

  const button = (label: string, onPress: () => void, filled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={{ borderWidth: 1, borderColor: filled ? colors.primary : colors.border, backgroundColor: filled ? colors.primary : "transparent", borderRadius: colors.radius, paddingHorizontal: 16, minHeight: 40, justifyContent: "center", opacity: busy ? 0.5 : 1 }}
    >
      <Text style={{ color: filled ? colors.primaryForeground : colors.foreground, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  const card = { borderWidth: 1, padding: 14, gap: 8, backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius };
  const undoable = newestAcceptedId(fixes);
  const muted = { color: colors.mutedForeground, fontSize: 13 };

  return (
    <View style={{ gap: 12 }}>
      <TextInput
        accessibilityLabel="Ask for a change"
        value={value}
        onChangeText={setValue}
        maxLength={MAX_CHARS}
        multiline
        editable={left !== 0}
        placeholder="Ask for a change..."
        placeholderTextColor={colors.mutedForeground}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, color: colors.foreground, padding: 12, minHeight: 64, textAlignVertical: "top" }}
      />
      {left === 0 ? <Text style={muted}>No changes left for this build.</Text> : button("Send", send, true)}
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
      {error !== null ? <Text style={{ color: colors.destructive }}>{error}</Text> : null}
      {fixes.map((fix) => (
        <View key={fix.id} style={card}>
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>{fix.instruction}</Text>
          <Text style={muted}>{STATUS_LABEL[fix.status]}</Text>
          {fix.status === "failed" ? <Text style={muted}>{fix.error?.message ?? "This change couldn't be made."}</Text> : null}
          {fix.summary ? <Text style={muted}>{fix.summary}</Text> : null}
          {fix.note ? <Text style={muted}>{fix.note}</Text> : null}
          {fix.changes.map((change) => (
            <Text key={`${change.action}:${change.path}`} style={muted}>{`${ACTION_LABEL[change.action]}  ${change.path}`}</Text>
          ))}
          {fix.status === "proposed" ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              {button("Accept", () => void run(async () => { await decideFix(jobId, fix.id, "accept"); onFilesChanged(); }), true)}
              {button("Reject", () => void run(() => decideFix(jobId, fix.id, "reject")))}
            </View>
          ) : null}
          {fix.id === undoable ? button("Undo", () => void run(async () => { await decideFix(jobId, fix.id, "undo"); onFilesChanged(); })) : null}
        </View>
      ))}
    </View>
  );
}
