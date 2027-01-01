import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useToast } from "@/components/ui/Toast";
import { useColors } from "@/hooks/useColors";
import { api, userFacingMessage, type PasskeyInfo } from "@/lib/api";
import { passkeysSupported } from "@/lib/passkey";

/** Add, list and remove passkeys. Hidden where the phone or build cannot use them. */
export function PasskeySection() {
  const colors = useColors();
  const toast = useToast();
  const supported = passkeysSupported();
  const [keys, setKeys] = useState<PasskeyInfo[]>([]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.listPasskeys().then(setKeys).catch(() => {});
  }, []);
  useEffect(() => {
    if (supported) load();
  }, [supported, load]);

  if (!supported) return null;

  const run = (work: () => Promise<void>) => {
    setBusy(true);
    work()
      .then(load)
      .catch((err) => toast.error("Passkey", userFacingMessage(err)))
      .finally(() => setBusy(false));
  };
  const box = { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12 } as const;

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.foreground, fontWeight: "700" }}>Passkeys</Text>
      {keys.map((key) => (
        <View key={key.id} style={[box, { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
          <Text style={{ color: colors.foreground }}>
            {key.synced ? "Synced passkey" : "Device passkey"}, {new Date(key.createdAt).toLocaleDateString()}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete passkey" disabled={busy} onPress={() => run(() => api.removePasskey(key.id))}>
            <Text style={{ color: colors.destructive }}>Delete</Text>
          </Pressable>
        </View>
      ))}
      <TextInput
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        placeholder="Password (not needed right after signing in)"
        placeholderTextColor={colors.mutedForeground}
        style={[box, { color: colors.foreground }]}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => run(async () => {
          await api.addPasskey(password);
          setPassword("");
        })}
        style={[box, { alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }]}
      >
        <Text style={{ color: colors.foreground, fontWeight: "600" }}>Add a Passkey</Text>
      </Pressable>
    </View>
  );
}
