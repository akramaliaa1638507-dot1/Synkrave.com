import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { ADMIN_GRANT_MAX } from "@/lib/api";
import { MAX_REASON_LENGTH, MIN_REASON_LENGTH } from "@/components/admin/ReasonModal";

/**
 * Grant credits to a user. Asks for a whole number of credits (1 to ADMIN_GRANT_MAX) and a
 * reason (3 to 300 characters). The server enforces the same limits and stores the reason in
 * the audit log, so this dialog checks them before sending.
 */

interface Props {
  visible: boolean;
  email: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (amount: number, reason: string) => void;
}

export function CreditsModal({ visible, email, busy, onCancel, onConfirm }: Props) {
  const colors = useColors();
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (visible) {
      setAmountText("");
      setReason("");
    }
  }, [visible]);

  const amount = amountText === "" ? NaN : parseInt(amountText, 10);
  const amountValid = Number.isInteger(amount) && amount >= 1 && amount <= ADMIN_GRANT_MAX;
  const overMax = Number.isInteger(amount) && amount > ADMIN_GRANT_MAX;
  const trimmed = reason.trim();
  const reasonValid = trimmed.length >= MIN_REASON_LENGTH;
  const canSubmit = amountValid && reasonValid && !busy;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.foreground }]}>Grant credits</Text>
            <Text style={[styles.message, { color: colors.mutedForeground }]}>
              Adds credits to {email}. They expire 365 days from now. This panel cannot take credits back, so
              check the number before confirming.
            </Text>

            <Text style={[styles.label, { color: colors.foreground }]}>Credits (1 to {ADMIN_GRANT_MAX})</Text>
            <TextInput
              value={amountText}
              onChangeText={(text) => setAmountText(text.replace(/[^0-9]/g, "").slice(0, 4))}
              editable={!busy}
              keyboardType="number-pad"
              placeholder="e.g. 50"
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.amountInput,
                { color: colors.foreground, borderColor: overMax ? colors.destructive : colors.border, backgroundColor: colors.background },
              ]}
            />
            {overMax ? (
              <Text style={[styles.hint, { color: colors.destructive }]}>Maximum is {ADMIN_GRANT_MAX} per grant.</Text>
            ) : (
              <View style={{ height: 14 }} />
            )}

            <Text style={[styles.label, { color: colors.foreground }]}>Reason (required)</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              editable={!busy}
              multiline
              maxLength={MAX_REASON_LENGTH}
              placeholder="Why are you granting these credits?"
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
                disabled={!canSubmit}
                onPress={() => onConfirm(amount, trimmed)}
                style={[styles.button, { backgroundColor: colors.primary, opacity: canSubmit ? 1 : 0.4 }]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.primaryForeground} />
                ) : (
                  <Text style={{ color: colors.primaryForeground, fontWeight: "700" }}>Grant credits</Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: { borderRadius: 16, borderWidth: 1, padding: 18, maxWidth: 480, width: "100%", alignSelf: "center" },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 6 },
  message: { fontSize: 14, lineHeight: 20, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  amountInput: { borderWidth: 1, borderRadius: 10, padding: 10, fontSize: 16 },
  hint: { fontSize: 12, marginTop: 4, marginBottom: 6 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 80, textAlignVertical: "top", fontSize: 15 },
  count: { fontSize: 12, alignSelf: "flex-end", marginTop: 4, marginBottom: 12 },
  buttons: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
