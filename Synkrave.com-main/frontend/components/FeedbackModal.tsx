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
import { FEEDBACK_COMMENT_MAX, api, isFeedbackLimit, userFacingMessage } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

/**
 * Send feedback: a rating from 1 to 5 (required) and an optional comment. The server allows one
 * submission per person per 24 hours and answers "feedback_limit" after that. The dialog sends
 * the request itself, so the Account screen only has to open and close it.
 */

interface Props {
  visible: boolean;
  onClose: () => void;
}

const RATINGS = [1, 2, 3, 4, 5];

export function FeedbackModal({ visible, onClose }: Props) {
  const colors = useColors();
  const toast = useToast();
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setRating(null);
      setComment("");
      setError(null);
    }
  }, [visible]);

  const canSend = rating !== null && !sending;

  const send = async () => {
    if (rating === null) return;
    setSending(true);
    setError(null);
    try {
      await api.submitFeedback({ rating, comment: comment.trim() || undefined });
      toast.success("Thank you", "Your feedback was sent.");
      onClose();
    } catch (err) {
      setError(
        isFeedbackLimit(err)
          ? "You already sent feedback today. Please try again tomorrow."
          : userFacingMessage(err, "Couldn't send your feedback. Please try again."),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={sending ? undefined : onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.foreground }]}>Send feedback</Text>
            <Text style={[styles.message, { color: colors.mutedForeground }]}>
              How is Synkrave working for you? You can send one message a day.
            </Text>

            <Text style={[styles.label, { color: colors.foreground }]}>Rating (required)</Text>
            <View style={styles.ratings}>
              {RATINGS.map((value) => {
                const selected = rating === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${value} out of 5`}
                    disabled={sending}
                    onPress={() => setRating(value)}
                    style={[
                      styles.ratingChip,
                      {
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: "700",
                        color: selected ? colors.primaryForeground : colors.foreground,
                      }}
                    >
                      {value}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.scaleRow}>
              <Text style={[styles.scaleText, { color: colors.mutedForeground }]}>1 = poor</Text>
              <Text style={[styles.scaleText, { color: colors.mutedForeground }]}>5 = great</Text>
            </View>

            <Text style={[styles.label, { color: colors.foreground }]}>Comment (optional)</Text>
            <TextInput
              value={comment}
              onChangeText={setComment}
              editable={!sending}
              multiline
              maxLength={FEEDBACK_COMMENT_MAX}
              placeholder="What worked, what didn't, what you'd like to see."
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <Text style={[styles.count, { color: colors.mutedForeground }]}>
              {comment.trim().length}/{FEEDBACK_COMMENT_MAX}
            </Text>

            {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}

            <View style={styles.buttons}>
              <Pressable
                disabled={sending}
                onPress={onClose}
                style={[styles.button, { borderColor: colors.border, borderWidth: 1 }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600" }}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={!canSend}
                onPress={() => void send()}
                style={[styles.button, { backgroundColor: colors.primary, opacity: canSend ? 1 : 0.4 }]}
              >
                {sending ? (
                  <ActivityIndicator color={colors.primaryForeground} />
                ) : (
                  <Text style={{ color: colors.primaryForeground, fontWeight: "700" }}>Send</Text>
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
  label: { fontSize: 13, fontWeight: "600", marginBottom: 8 },
  ratings: { flexDirection: "row", gap: 10 },
  ratingChip: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  scaleRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, marginBottom: 16 },
  scaleText: { fontSize: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 100, textAlignVertical: "top", fontSize: 15 },
  count: { fontSize: 12, alignSelf: "flex-end", marginTop: 4, marginBottom: 10 },
  error: { fontSize: 13, marginBottom: 10 },
  buttons: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
