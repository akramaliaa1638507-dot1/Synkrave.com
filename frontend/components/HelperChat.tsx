import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supportMailto } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { userFacingMessage } from "@/lib/api";
import {
  HELPER_MAX_MESSAGE_CHARS,
  getHelperStatus,
  isHelperLimit,
  sendHelperMessage,
  type HelperTurn,
} from "@/lib/helperChatApi";

/**
 * The free helper chatbot window. It only explains Synkrave's features and plans, and each person
 * gets a limited number of messages per day (the server counts and enforces it; the number shown
 * here is only what the server last said). The conversation stays while the app is open, and the
 * greeting below is drawn by the app, not sent to the model.
 *
 * Only finished question and answer pairs are kept, so the history sent along always alternates
 * user / assistant and ends with an assistant turn, which is what the server requires. The question
 * being answered is held separately as `pending` and drawn as a bubble until its answer arrives; if
 * the request fails it is put back in the text box and never enters the history.
 *
 * HISTORY_SENT should match the server's HELPER_MAX_HISTORY_MESSAGES
 * (backend/src/config/helper-knowledge.ts).
 */

interface Props {
  visible: boolean;
  onClose: () => void;
}

const GREETING =
  "Hi! I can explain Synkrave's features and plans: templates, credits, editing, exporting and more. What would you like to know?";
const HISTORY_SENT = 6;

export function HelperChat({ visible, onClose }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [turns, setTurns] = useState<HelperTurn[]>([]);
  const [input, setInput] = useState("");
  // The question being answered right now. Shown as a bubble until the answer arrives.
  const [pending, setPending] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const loadStatus = useCallback(async () => {
    try {
      const status = await getHelperStatus();
      setRemaining(status.remaining);
    } catch {
      // The number is only a hint. Sending a message still works and the server decides.
    }
  }, []);

  useEffect(() => {
    if (visible) void loadStatus();
  }, [visible, loadStatus]);

  const outOfMessages = remaining !== null && remaining <= 0;
  const text = input.trim();
  const canSend = text.length > 0 && !sending && !outOfMessages;

  const send = async () => {
    if (!canSend) return;
    const question = text;
    const history = turns.slice(-HISTORY_SENT);
    setSending(true);
    setError(null);
    setPending(question);
    setInput("");
    try {
      const answer = await sendHelperMessage({ message: question, history });
      setTurns((prev) => [...prev, { role: "user", content: question }, { role: "assistant", content: answer.reply }]);
      setRemaining(answer.remaining);
    } catch (err) {
      setInput(question);
      if (isHelperLimit(err)) setRemaining(0);
      setError(userFacingMessage(err, "The helper couldn't answer. Please try again."));
    } finally {
      setPending(null);
      setSending(false);
    }
  };

  const bubble = (role: HelperTurn["role"], content: string, key: string) => {
    const mine = role === "user";
    return (
      <View
        key={key}
        style={[
          styles.bubble,
          mine ? styles.mine : styles.theirs,
          { backgroundColor: mine ? colors.primary : colors.card, borderColor: mine ? colors.primary : colors.border },
        ]}
      >
        <Text selectable style={{ color: mine ? colors.primaryForeground : colors.foreground, fontSize: 14, lineHeight: 20 }}>
          {content}
        </Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.foreground }]}>Synkrave helper</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
              {remaining === null ? "Free" : `Free · ${Math.max(remaining, 0)} messages left today`}
            </Text>
          </View>
          <Pressable accessibilityLabel="Close helper" onPress={onClose} hitSlop={12}>
            <Feather name="x" size={22} color={colors.foreground} />
          </Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 10, paddingVertical: 12 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {bubble("assistant", GREETING, "greeting")}
          {turns.map((turn, index) => bubble(turn.role, turn.content, `t${index}`))}
          {pending !== null ? bubble("user", pending, "pending") : null}
          {sending ? <ActivityIndicator style={styles.theirs} color={colors.primary} /> : null}
        </ScrollView>

        {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}
        {outOfMessages ? (
          <Text style={[styles.error, { color: colors.mutedForeground }]}>
            You've used today's free messages. They come back tomorrow. For anything urgent,{" "}
            <Text
              style={{ color: colors.primary, fontWeight: "600" }}
              onPress={() => void Linking.openURL(supportMailto("Synkrave support"))}
            >
              contact support
            </Text>
            .
          </Text>
        ) : null}

        <View style={styles.inputRow}>
          <TextInput
            value={input}
            onChangeText={setInput}
            editable={!sending && !outOfMessages}
            maxLength={HELPER_MAX_MESSAGE_CHARS}
            multiline
            placeholder="Ask about plans, credits, templates..."
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
          />
          <Pressable
            accessibilityLabel="Send"
            disabled={!canSend}
            onPress={() => void send()}
            style={[styles.sendButton, { backgroundColor: colors.primary, opacity: canSend ? 1 : 0.4 }]}
          >
            <Feather name="send" size={18} color={colors.primaryForeground} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 8 },
  title: { fontSize: 17, fontWeight: "700" },
  bubble: { maxWidth: "88%", borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 },
  mine: { alignSelf: "flex-end" },
  theirs: { alignSelf: "flex-start" },
  error: { fontSize: 13, lineHeight: 18, marginBottom: 8 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, maxHeight: 110, fontSize: 15 },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
