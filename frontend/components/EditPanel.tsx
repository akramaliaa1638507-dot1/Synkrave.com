import { Feather } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useEditHistory } from "@/hooks/useEditHistory";
import type { EditHistoryItem } from "@/lib/api";
import { LEGACY_NOT_EDITABLE_MESSAGE, type EditState } from "@/lib/editController";

/**
 * The chat-edit box under a generated blueprint. It only draws and reports; the state machine is
 * lib/editController.ts and the rules (paid plans, revisions, pricing) are the server's.
 *
 * What shows:
 * - while the generation is being saved as a project: a one-line "getting ready" note
 * - nothing, when no project is open (the save failed and a toast already said so)
 * - a legacy blueprint (no revision): a note that chat edits need a newly generated blueprint
 * - a free plan (`canEdit` false): an upgrade card instead of a box that can only fail with a 403
 * - otherwise: the earlier changes (chat history), the edit box, the last result, and any error
 *
 * The chat history is loaded here (hooks/useEditHistory.ts) so every screen that shows this
 * panel gets it. It reloads by itself after each saved edit, because the revision changes.
 */

export const MAX_EDIT_CHARS = 2000;

/** How many earlier changes show before the person taps "Show all". */
const COLLAPSED_COUNT = 3;

export interface EditPanelProps {
  state: EditState;
  /** From the account's plan (paid = monthly). The server still enforces it. */
  canEdit: boolean;
  onSubmit: (instruction: string) => void;
  onUpgradePress: () => void;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function EditPanel({ state, canEdit, onSubmit, onUpgradePress }: EditPanelProps) {
  const colors = useColors();
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);
  const busy = state.status === "editing";

  const history = useEditHistory({
    projectId: state.projectId,
    enabled: canEdit && state.projectId !== null && state.revision !== null,
    refreshKey: state.revision,
  });

  // Clear the box only after a change was saved. A failed or conflicting edit keeps the text.
  useEffect(() => {
    if (state.lastEdit?.changed) {
      setText("");
    }
  }, [state.lastEdit]);

  // A different project starts with its history folded again.
  useEffect(() => {
    setExpanded(false);
  }, [state.projectId]);

  const card = [styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }];

  if (state.status === "opening") {
    return (
      <View style={[card, styles.row]}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={[styles.note, { color: colors.mutedForeground }]}>Getting the editor ready…</Text>
      </View>
    );
  }

  if (state.projectId === null) {
    return null;
  }

  if (state.revision === null) {
    return (
      <View style={card}>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>{LEGACY_NOT_EDITABLE_MESSAGE}</Text>
      </View>
    );
  }

  if (!canEdit) {
    return (
      <View style={card}>
        <Text style={[styles.title, { color: colors.foreground }]}>Edit by chat</Text>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Ask for changes in plain language and the blueprint updates. Chat edits are on paid plans.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onUpgradePress}
          style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
        >
          <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>See plans</Text>
        </Pressable>
      </View>
    );
  }

  const trimmed = text.trim();
  const disabled = busy || trimmed.length === 0;

  const total = history.items.length;
  const canFold = total > COLLAPSED_COUNT;
  const visible: EditHistoryItem[] = expanded || !canFold ? history.items : history.items.slice(total - COLLAPSED_COUNT);
  const showHistory = total > 0 || history.loading || history.error !== null;

  return (
    <View style={card}>
      <Text style={[styles.title, { color: colors.foreground }]}>Edit by chat</Text>

      {showHistory ? (
        <View style={[styles.history, { borderColor: colors.border, borderRadius: colors.radius }]}>
          <View style={styles.historyHeader}>
            <Text style={[styles.historyTitle, { color: colors.foreground }]}>Previous changes</Text>
            {history.loading && total === 0 ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            {canFold ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={expanded ? "Show fewer previous changes" : "Show all previous changes"}
                onPress={() => setExpanded((value) => !value)}
                hitSlop={8}
              >
                <Text style={[styles.link, { color: colors.primary }]}>{expanded ? "Show less" : `Show all (${total})`}</Text>
              </Pressable>
            ) : null}
          </View>

          {expanded && history.hasMore ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: history.loadingMore, busy: history.loadingMore }}
              disabled={history.loadingMore}
              onPress={() => void history.loadOlder()}
              hitSlop={8}
              style={styles.row}
            >
              {history.loadingMore ? <ActivityIndicator size="small" color={colors.primary} /> : null}
              <Text style={[styles.link, { color: colors.primary }]}>Load older</Text>
            </Pressable>
          ) : null}

          {visible.map((item) => {
            const when = formatWhen(item.createdAt);
            return (
              <View key={item.id} style={styles.historyItem}>
                <Text style={[styles.historyInstruction, { color: colors.foreground }]}>{item.instruction}</Text>
                {item.summary ? (
                  <Text style={[styles.note, { color: colors.mutedForeground }]}>{item.summary}</Text>
                ) : null}
                {when !== "" || item.revision !== null ? (
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                    {[when, item.revision !== null ? `Version ${item.revision}` : ""].filter((part) => part !== "").join(" · ")}
                  </Text>
                ) : null}
              </View>
            );
          })}

          {history.error !== null ? (
            <View style={styles.row}>
              <Text style={[styles.note, styles.flex, { color: colors.destructive }]}>{history.error}</Text>
              <Pressable accessibilityRole="button" onPress={history.reload} hitSlop={8}>
                <Text style={[styles.link, { color: colors.primary }]}>Retry</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <TextInput
        value={text}
        onChangeText={setText}
        editable={!busy}
        multiline
        maxLength={MAX_EDIT_CHARS}
        placeholder="e.g. Add a pricing page, or rename Orders to Purchases"
        placeholderTextColor={colors.mutedForeground}
        style={[
          styles.input,
          { color: colors.foreground, borderColor: colors.input, borderRadius: colors.radius, backgroundColor: colors.background },
        ]}
      />
      {state.error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{state.error}</Text> : null}
      {state.error === null && state.lastEdit !== null ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {state.lastEdit.changed
            ? `${state.lastEdit.summary || "Updated."} (${state.lastEdit.creditsCharged} credit${state.lastEdit.creditsCharged === 1 ? "" : "s"})`
            : "Nothing changed, and no credits were used."}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => onSubmit(trimmed)}
        style={[
          styles.button,
          { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: disabled ? 0.5 : 1 },
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <View style={styles.row}>
            <Feather name="edit-3" size={16} color={colors.primaryForeground} />
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Apply change</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  title: { fontSize: 16, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18 },
  meta: { fontSize: 12, lineHeight: 16 },
  link: { fontSize: 13, fontWeight: "600" },
  history: { borderWidth: 1, padding: 12, gap: 10 },
  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  historyTitle: { fontSize: 14, fontWeight: "600", flex: 1 },
  historyItem: { gap: 2 },
  historyInstruction: { fontSize: 14, lineHeight: 19, fontWeight: "500" },
  input: { borderWidth: 1, minHeight: 72, padding: 12, fontSize: 15, textAlignVertical: "top" },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 16, minHeight: 44 },
  buttonText: { fontSize: 15, fontWeight: "600" },
});
