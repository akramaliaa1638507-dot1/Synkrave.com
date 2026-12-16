import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { userFacingMessage } from "@/lib/api";
import { authedJson } from "@/lib/authedFetch";

/** Shown when the server refuses a run with email_not_verified. */
export function VerifyEmail({ onVerified }: { onVerified: () => void }) {
  const colors = useColors();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (error) {
      setMessage(userFacingMessage(error));
    }
    setBusy(false);
  };

  const send = () =>
    run(async () => {
      const result = (await authedJson("POST", "/api/auth/verify-email/send", {})) as { verified: boolean };
      if (result.verified) onVerified();
      else setSent(true);
    });

  const confirm = () =>
    run(async () => {
      await authedJson("POST", "/api/auth/verify-email", { code });
      onVerified();
    });

  const button = (label: string, onPress: () => void, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={onPress}
      style={{ backgroundColor: colors.primary, borderRadius: colors.radius, paddingHorizontal: 16, minHeight: 44, justifyContent: "center", opacity: off ? 0.5 : 1 }}
    >
      <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, backgroundColor: colors.card, padding: 14, gap: 10 }}>
      <Text style={{ color: colors.foreground }}>{sent ? "Enter the 6-digit code we emailed you." : "Confirm your email to generate."}</Text>
      {sent ? (
        <TextInput
          accessibilityLabel="6-digit code"
          value={code}
          onChangeText={(text) => setCode(text.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={6}
          style={{ borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, color: colors.foreground, padding: 12 }}
        />
      ) : null}
      {message !== null ? <Text style={{ color: colors.destructive }}>{message}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {sent ? button("Confirm", () => void confirm(), busy || code.length !== 6) : null}
        {button(sent ? "Send again" : "Send code", () => void send(), busy)}
      </View>
    </View>
  );
}
