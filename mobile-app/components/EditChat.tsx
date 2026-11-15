import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useEditEstimate } from "@/hooks/useEditEstimate";
import type { DiffLine } from "@/lib/blueprintDiff";
import type { ChatTurn } from "@/lib/editController";

/**
 * The edit chat: each question on the right, the answer under it, then the box to ask the next one.
 * A chat edit is two steps, like the website. The AI makes a PREVIEW: nothing is saved and no
 * credits are taken. The person then presses Accept (saves it, takes the credits) or Reject.
 * This component only draws and reports. The state machine is lib/editController.ts.
 */

export const MAX_EDIT_CHARS = 2000;
/** The character count appears from here, so it is not noise while typing normally. */
const SHOW_COUNT_AT = 1800;

const SIGN_COLORS = { "+": "#22C55E", "-": "#FF7184", "~": "#F59E0B" } as const;

export function creditsText(amount: number): string {
  return `${amount.toLocaleString("en-US")} ${amount === 1 ? "credit" : "credits"}`;
}

export interface EditChatProps {
  projectId: string | null;
  turns: readonly ChatTurn[];
  /** A request is running (preview or save). */
  busy: boolean;
  /** Why the box is off, or null. For example an archived project or a preview that waits. */
  disabledReason: string | null;
  /** The version the project is at now, for the "Run again" label. */
  latestRevision: number | null;
  onAsk: (instruction: string) => void;
  onAccept: (turnId: number) => void;
  onReject: (turnId: number) => void;
  onRunAgain: (turnId: number) => void;
  onUpgradePress: () => void;
}

function DiffCard({ lines, fromRevision, revision }: { lines: readonly DiffLine[]; fromRevision?: number; revision?: number }) {
  const colors = useColors();
  if (lines.length === 0) {
    return null;
  }
  return (
    <View style={[styles.diff, { borderColor: colors.border, borderRadius: colors.radius }]}>
      <Text style={[styles.diffHead, { color: colors.mutedForeground, borderColor: colors.border }]}>
        Changes{fromRevision !== undefined && revision !== undefined ? ` · v${fromRevision} to v${revision}` : ""}
      </Text>
      {lines.map((line, index) => (
        <Text key={`${index}-${line.text}`} style={[styles.diffLine, { color: SIGN_COLORS[line.sign] }]}>
          {line.sign} {line.text}
        </Text>
      ))}
    </View>
  );
}

function Answer({ turn, props }: { turn: ChatTurn; props: EditChatProps }) {
  const colors = useColors();
  const locked = props.busy;
  const summary = turn.summary === undefined || turn.summary === "" ? "Here is the change." : turn.summary;

  const runAgain = (
    <Pressable
      accessibilityRole="button"
      disabled={locked}
      onPress={() => props.onRunAgain(turn.id)}
      style={[styles.outline, { borderColor: colors.border, borderRadius: colors.radius, opacity: locked ? 0.5 : 1 }]}
    >
      <Text style={[styles.buttonText, { color: colors.foreground }]}>
        {props.latestRevision === null ? "Run again" : `Run again on v${props.latestRevision}`}
      </Text>
    </Pressable>
  );

  const seePlans = turn.needsUpgrade === true ? (
    <Pressable accessibilityRole="button" onPress={props.onUpgradePress} hitSlop={8}>
      <Text style={[styles.link, { color: colors.primary }]}>See plans</Text>
    </Pressable>
  ) : null;

  switch (turn.status) {
    case "pending":
      return (
        <View accessibilityLiveRegion="polite" style={styles.row}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.note, { color: colors.mutedForeground }]}>Working on it</Text>
        </View>
      );
    case "preview":
      return (
        <View style={styles.answer}>
          <Text style={[styles.body, { color: colors.foreground }]}>{summary}</Text>
          <DiffCard lines={turn.lines ?? []} fromRevision={turn.fromRevision} revision={turn.revision} />
          <View style={styles.spread}>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>Preview only. Not saved yet.</Text>
            {turn.credits !== undefined ? (
              <Text style={[styles.meta, { color: colors.foreground }]}>{creditsText(turn.credits)}</Text>
            ) : null}
          </View>
          {turn.notice !== undefined ? (
            <View style={styles.answer}>
              <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.destructive }]}>
                {turn.notice}
              </Text>
              {seePlans}
            </View>
          ) : null}
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: locked }}
              disabled={locked}
              onPress={() => props.onReject(turn.id)}
              style={[styles.outline, styles.half, { borderColor: colors.border, borderRadius: colors.radius, opacity: locked ? 0.5 : 1 }]}
            >
              <Text style={[styles.buttonText, { color: colors.foreground }]}>Reject</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: locked }}
              disabled={locked}
              onPress={() => props.onAccept(turn.id)}
              style={[styles.solid, styles.half, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: locked ? 0.5 : 1 }]}
            >
              <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Accept and save</Text>
            </Pressable>
          </View>
        </View>
      );
    case "saving":
      return (
        <View style={styles.answer}>
          <Text style={[styles.body, { color: colors.foreground }]}>{turn.summary ?? "Done."}</Text>
          <DiffCard lines={turn.lines ?? []} fromRevision={turn.fromRevision} revision={turn.revision} />
          <View style={styles.row}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>Saving</Text>
          </View>
        </View>
      );
    case "saved":
      return (
        <View style={styles.answer}>
          <Text style={[styles.body, { color: colors.foreground }]}>{turn.summary ?? "Done."}</Text>
          <DiffCard lines={turn.lines ?? []} fromRevision={turn.fromRevision} revision={turn.revision} />
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            Saved as v{turn.revision}
            {turn.credits !== undefined ? ` · ${creditsText(turn.credits)}` : ""}
          </Text>
        </View>
      );
    case "rejected":
      return (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Rejected. Nothing was saved and no credits were used.
        </Text>
      );
    case "unchanged":
      return (
        <Text style={[styles.body, { color: colors.foreground }]}>
          Nothing needed to change, so nothing was saved and no credits were used.
        </Text>
      );
    case "stale":
      return (
        <View style={[styles.answer, styles.warnBox, { borderColor: SIGN_COLORS["~"], borderRadius: colors.radius }]}>
          <Text style={[styles.body, { color: SIGN_COLORS["~"] }]}>This project changed somewhere else</Text>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            This preview was made from an older version. Nothing was saved and no credits were used.
          </Text>
          {runAgain}
        </View>
      );
    case "expired":
      return (
        <View style={styles.answer}>
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            This preview expired. Nothing was saved and no credits were used.
          </Text>
          {runAgain}
        </View>
      );
    case "error":
      return (
        <View style={styles.answer}>
          <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.destructive }]}>
            {turn.error}
          </Text>
          {seePlans}
        </View>
      );
    default:
      return null;
  }
}

export function EditChat(props: EditChatProps) {
  const colors = useColors();
  const [text, setText] = useState("");
  const blocked = props.busy || props.disabledReason !== null;
  const trimmed = text.trim();
  const estimate = useEditEstimate(props.projectId, text, props.disabledReason === null);

  const send = () => {
    if (trimmed === "" || blocked) {
      return;
    }
    props.onAsk(trimmed);
    setText("");
  };

  return (
    <View style={styles.wrap}>
      {props.turns.length === 0 ? (
        <Text style={[styles.empty, { color: colors.mutedForeground, borderColor: colors.border, borderRadius: colors.radius }]}>
          Changes you ask for show up here. Saved ones from earlier are in History.
        </Text>
      ) : (
        <View style={styles.turns}>
          {props.turns.map((turn) => (
            <View key={turn.id} style={styles.turn}>
              <Text style={[styles.question, { color: colors.foreground, borderColor: colors.border }]}>
                {turn.instruction}
              </Text>
              <Answer turn={turn} props={props} />
            </View>
          ))}
        </View>
      )}

      {props.disabledReason !== null ? (
        <Text style={[styles.meta, styles.center, { color: colors.mutedForeground }]}>{props.disabledReason}</Text>
      ) : null}

      <View style={[styles.composer, { borderColor: colors.border, backgroundColor: colors.background }]}>
        <TextInput
          accessibilityLabel="Ask for a change"
          editable={props.disabledReason === null}
          maxLength={MAX_EDIT_CHARS}
          multiline
          onChangeText={setText}
          placeholder="Ask for a change..."
          placeholderTextColor={colors.mutedForeground}
          style={[styles.input, { color: colors.foreground }]}
          value={text}
        />
        <Pressable
          accessibilityLabel="Send change request"
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked || trimmed === "", busy: props.busy }}
          disabled={blocked || trimmed === ""}
          onPress={send}
          style={[styles.send, { backgroundColor: colors.primary, opacity: blocked || trimmed === "" ? 0.4 : 1 }]}
        >
          {props.busy ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <Feather name="arrow-up" size={18} color={colors.primaryForeground} />
          )}
        </Pressable>
      </View>

      <View style={styles.spread}>
        {estimate === null ? (
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>Uses credits only if you accept</Text>
        ) : estimate.enough ? (
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            Uses up to {creditsText(estimate.maxCredits)} if you accept
          </Text>
        ) : (
          <Text style={[styles.meta, { color: SIGN_COLORS["~"] }]}>
            Could need up to {creditsText(estimate.maxCredits)}. You have {estimate.balance.toLocaleString("en-US")}.
          </Text>
        )}
        {text.length >= SHOW_COUNT_AT ? (
          <Text style={[styles.meta, { color: text.length >= MAX_EDIT_CHARS ? SIGN_COLORS["~"] : colors.mutedForeground }]}>
            {text.length.toLocaleString("en-US")} / {MAX_EDIT_CHARS.toLocaleString("en-US")}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  turns: { gap: 20 },
  turn: { gap: 10 },
  question: {
    alignSelf: "flex-end",
    borderRadius: 16,
    borderWidth: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    maxWidth: "85%",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  answer: { gap: 10 },
  row: { alignItems: "center", flexDirection: "row", gap: 8 },
  spread: { alignItems: "center", flexDirection: "row", gap: 12, justifyContent: "space-between" },
  buttons: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  outline: { alignItems: "center", borderWidth: 1, justifyContent: "center", minHeight: 44, paddingHorizontal: 14 },
  solid: { alignItems: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 14 },
  buttonText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  body: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 21 },
  note: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 },
  meta: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 16 },
  center: { textAlign: "center" },
  link: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  empty: { borderWidth: 1, fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18, padding: 14 },
  warnBox: { borderWidth: 1, padding: 12 },
  diff: { borderWidth: 1 },
  diffHead: { borderBottomWidth: 1, fontFamily: "Inter_400Regular", fontSize: 12, paddingHorizontal: 12, paddingVertical: 8 },
  diffLine: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 17, paddingHorizontal: 12, paddingVertical: 5 },
  composer: { alignItems: "flex-end", borderRadius: 24, borderWidth: 1, flexDirection: "row", gap: 8, paddingBottom: 6, paddingLeft: 16, paddingRight: 6, paddingTop: 6 },
  input: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 20, maxHeight: 96, minHeight: 36, paddingVertical: 8 },
  send: { alignItems: "center", borderRadius: 999, height: 36, justifyContent: "center", width: 36 },
});
