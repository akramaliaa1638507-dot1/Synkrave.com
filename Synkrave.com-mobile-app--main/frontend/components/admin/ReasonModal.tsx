import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * Every admin change asks for a reason first. The server requires 3 to 300 characters and
 * stores it in the audit log, so this dialog enforces the same rule before sending.
 */

export const MIN_REASON_LENGTH = 3;
export const MAX_REASON_LENGTH = 300;

interface Props {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function ReasonModal({ visible, title, message, confirmLabel, destructive, busy, onCancel, onConfirm }: Props) {
  const colors = useColors();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (visible) setReason("");
  }, [visible]);

  const trimmed = reason.trim();
  const valid = trimmed.length >= MIN_REASON_LENGTH;
  const accent = destructive ? colors.destructive : colors.primary;
  const accentText = destructive ? colors.destructiveForeground : colors.primaryForeground;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.backdrop}
      >
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
          <Text style={[styles.message, { color: colors.mutedForeground }]}>{message}</Text>

          <Text style={[styles.label, { color: colors.foreground }]}>Reason (required)</Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            editable={!busy}
            multiline
            maxLength={MAX_REASON_LENGTH}
            placeholder="Why are you making this change?"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
          />
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {trimmed.length}/{MAX_REASON_LENGTH}
          </Text>

          <View style={styles.buttons}>
            <Pressable
              disabled={busy}
              onPress={onCancel}
              style={[styles.button, { borderColor: colors.border, borderWidth: 1 }]}
            >
              <Text style={{ color: colors.foreground, fontWeight: "600" }}>Cancel</Text>
            </Pressable>
            <Pressable
              disabled={!valid || busy}
              onPress={() => onConfirm(trimmed)}
              style={[styles.button, { backgroundColor: accent, opacity: valid && !busy ? 1 : 0.4 }]}
            >
              {busy ? (
                <ActivityIndicator color={accentText} />
              ) : (
                <Text style={{ color: accentText, fontWeight: "700" }}>{confirmLabel}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 20 },
  card: { borderRadius: 16, borderWidth: 1, padding: 18, maxWidth: 480, width: "100%", alignSelf: "center" },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 6 },
  message: { fontSize: 14, lineHeight: 20, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 80, textAlignVertical: "top", fontSize: 15 },
  count: { fontSize: 12, alignSelf: "flex-end", marginTop: 4, marginBottom: 12 },
  buttons: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
