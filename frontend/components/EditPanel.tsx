import { Feather } from "@expo/vector-icons";
import { useEffect, useState, type ReactElement } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useBlueprintCheck } from "@/hooks/useBlueprintCheck";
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
 * Check & fix (only when `onFix` is passed):
 * - "Check blueprint" is free on every plan. It lists what is missing or unfinished.
 * - "Fix with AI" is paid. It sends the problems the server found to the same pipeline as chat
 *   edits and uses credits. The check result remembers the revision it was made on; once the
 *   blueprint moves on, the result is treated as out of date and Fix stays off until the person
 *   checks again. After a fix the check runs again by itself so what is left is visible.
 *
 * The chat history is loaded here (hooks/useEditHistory.ts) so every screen that shows this
 * panel gets it. It reloads by itself after each saved edit, because the revision changes.
 */

export const MAX_EDIT_CHARS = 2000;

/** How many earlier changes show before the person taps "Show all". */
const COLLAPSED_COUNT = 3;

/** How many problems show before the person taps "Show all". */
const COLLAPSED_ISSUES = 5;

/** One fix run works on at most this many problems. Keep in sync with MAX_FIX_ISSUES on the server. */
const FIX_BATCH_SIZE = 8;

export interface EditPanelProps {
  state: EditState;
  /** From the account's plan (paid = monthly). The server still enforces it. */
  canEdit: boolean;
  onSubmit: (instruction: string) => void;
  onUpgradePress: () => void;
  /**
   * Runs the AI fix (useProjectEdit().fix). Omit it and the Check & fix section is not shown.
   * It must resolve when the fix has finished, so the check can run again afterwards.
   */
  onFix?: (issueIds?: string[]) => Promise<void>;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function creditsText(count: number): string {
  return `${count} credit${count === 1 ? "" : "s"}`;
}

export function EditPanel({ state, canEdit, onSubmit, onUpgradePress, onFix }: EditPanelProps) {
  const colors = useColors();
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [issuesExpanded, setIssuesExpanded] = useState(false);
  const [fixing, setFixing] = useState(false);
  const busy = state.status === "editing";

  const history = useEditHistory({
    projectId: state.projectId,
    enabled: canEdit && state.projectId !== null && state.revision !== null,
    refreshKey: state.revision,
  });

  const check = useBlueprintCheck({
    projectId: state.projectId,
    enabled: onFix !== undefined && state.projectId !== null && state.revision !== null,
  });

  // Clear the box only after a chat change was saved. A failed or conflicting edit keeps the
  // text, and so does a fix, so a half-written request is never lost.
  useEffect(() => {
    if (state.lastEdit?.changed && state.lastEdit.source === "edit") {
      setText("");
    }
  }, [state.lastEdit]);

  // A different project starts with its history and problem list folded again.
  useEffect(() => {
    setExpanded(false);
    setIssuesExpanded(false);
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

  const handleFix = async (): Promise<void> => {
    if (onFix === undefined || fixing) {
      return;
    }
    setFixing(true);
    try {
      await onFix();
    } finally {
      setFixing(false);
    }
    // Show what is left, whatever the outcome. The check is free.
    void check.run();
  };

  let checkSection: ReactElement | null = null;
  if (onFix !== undefined) {
    const result = check.result;
    const stale = result !== null && result.revision !== state.revision;
    const issues = result !== null && !stale ? result.issues : [];
    const shownIssues = issuesExpanded ? issues : issues.slice(0, COLLAPSED_ISSUES);
    const hasProblems = result !== null && !stale && result.total > 0;
    const archived = state.projectStatus === "archived";
    const checkDisabled = check.loading || busy;
    const fixDisabled = busy || check.loading || fixing || stale || archived;
    const lastFix = state.error === null && state.lastEdit !== null && state.lastEdit.source === "fix" ? state.lastEdit : null;

    checkSection = (
      <View style={[styles.section, { borderColor: colors.border, borderRadius: colors.radius }]}>
        <Text style={[styles.historyTitle, { color: colors.foreground }]}>Check blueprint</Text>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Free. Looks for missing or unfinished parts, like empty pages, buttons that go nowhere or steps nothing leads to.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: checkDisabled, busy: check.loading }}
          disabled={checkDisabled}
          onPress={() => void check.run()}
          style={[
            styles.outlineButton,
            { borderColor: colors.primary, borderRadius: colors.radius, opacity: checkDisabled ? 0.5 : 1 },
          ]}
        >
          {check.loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <View style={styles.row}>
              <Feather name="check-circle" size={16} color={colors.primary} />
              <Text style={[styles.buttonText, { color: colors.primary }]}>
                {result !== null ? "Check again" : "Check blueprint"}
              </Text>
            </View>
          )}
        </Pressable>

        {check.error !== null ? (
          <Text style={[styles.note, { color: colors.destructive }]}>{check.error}</Text>
        ) : null}

        {stale ? (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            The blueprint changed since the last check. Check again to see what is left.
          </Text>
        ) : null}

        {result !== null && !stale && result.total === 0 ? (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>No problems found.</Text>
        ) : null}

        {hasProblems && result !== null ? (
          <View style={styles.issueList}>
            <Text style={[styles.issueSummary, { color: colors.foreground }]}>
              {[
                result.errors > 0 ? `${result.errors} error${result.errors === 1 ? "" : "s"}` : "",
                result.warnings > 0 ? `${result.warnings} warning${result.warnings === 1 ? "" : "s"}` : "",
              ]
                .filter((part) => part !== "")
                .join(", ")}
              {result.truncated ? ` (showing the first ${result.issues.length})` : ""}
            </Text>

            {shownIssues.map((issue) => (
              <View key={issue.id} style={styles.issueRow}>
                <Text
                  style={[
                    styles.issueBadge,
                    { color: issue.severity === "error" ? colors.destructive : colors.mutedForeground },
                  ]}
                >
                  {issue.severity === "error" ? "Error" : "Warning"}
                </Text>
                <Text style={[styles.note, styles.flex, { color: colors.foreground }]}>{issue.message}</Text>
              </View>
            ))}

            {issues.length > COLLAPSED_ISSUES ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={issuesExpanded ? "Show fewer problems" : "Show all problems"}
                onPress={() => setIssuesExpanded((value) => !value)}
                hitSlop={8}
              >
                <Text style={[styles.link, { color: colors.primary }]}>
                  {issuesExpanded ? "Show less" : `Show all (${issues.length})`}
                </Text>
              </Pressable>
            ) : null}

            {canEdit ? (
              <View style={styles.fixBlock}>
                <Text style={[styles.note, { color: colors.mutedForeground }]}>
                  {archived
                    ? "Restore this project to fix it."
                    : `Fix with AI uses credits, like a chat edit. It works on up to ${FIX_BATCH_SIZE} problems at a time, the most serious first, and you pay nothing if it changes nothing.`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: fixDisabled, busy: fixing }}
                  disabled={fixDisabled}
                  onPress={() => void handleFix()}
                  style={[
                    styles.button,
                    { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: fixDisabled ? 0.5 : 1 },
                  ]}
                >
                  {fixing ? (
                    <ActivityIndicator size="small" color={colors.primaryForeground} />
                  ) : (
                    <View style={styles.row}>
                      <Feather name="tool" size={16} color={colors.primaryForeground} />
                      <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Fix with AI</Text>
                    </View>
                  )}
                </Pressable>
              </View>
            ) : (
              <View style={styles.fixBlock}>
                <Text style={[styles.note, { color: colors.mutedForeground }]}>
                  Fixing with AI is on paid plans.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={onUpgradePress}
                  style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
                >
                  <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>See plans</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        {lastFix !== null ? (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {lastFix.changed
              ? `${lastFix.summary || "Fixed."} (${creditsText(lastFix.creditsCharged)})`
              : "Nothing changed, and no credits were used."}
          </Text>
        ) : null}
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
        {checkSection}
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
      {state.error === null && state.lastEdit !== null && state.lastEdit.source === "edit" ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {state.lastEdit.changed
            ? `${state.lastEdit.summary || "Updated."} (${creditsText(state.lastEdit.creditsCharged)})`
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
        {busy && !fixing ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <View style={styles.row}>
            <Feather name="edit-3" size={16} color={colors.primaryForeground} />
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Apply change</Text>
          </View>
        )}
      </Pressable>

      {checkSection}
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
  section: { borderWidth: 1, padding: 12, gap: 10 },
  outlineButton: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    minHeight: 44,
  },
  issueList: { gap: 8 },
  issueSummary: { fontSize: 13, fontWeight: "600" },
  issueRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  issueBadge: { fontSize: 12, fontWeight: "700", minWidth: 56, lineHeight: 18 },
  fixBlock: { gap: 8 },
});
