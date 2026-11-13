import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { GIT_PROVIDER_INFO, type GitProvider } from "@/lib/gitApi";

/**
 * Step one of pushing to GitHub or Bitbucket: paste an access token (and, for Bitbucket, the
 * Atlassian account's email). It only draws and reports; the request is made by
 * hooks/useGitRemote.ts and the token is checked by the server.
 *
 * What differs per service (the link, the help text, the email box) comes from GIT_PROVIDER_INFO.
 */

const MIN_TOKEN_CHARS = 8;

export interface GitConnectFormProps {
  provider: GitProvider;
  busy: boolean;
  error: string | null;
  onConnect: (input: { token: string; email?: string }) => void;
}

export function GitConnectForm({ provider, busy, error, onConnect }: GitConnectFormProps) {
  const colors = useColors();
  const info = GIT_PROVIDER_INFO[provider];
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const trimmedToken = token.trim();
  const trimmedEmail = email.trim();
  const ready = trimmedToken.length >= MIN_TOKEN_CHARS && (!info.needsEmail || trimmedEmail.includes("@"));
  const disabled = busy || !ready;

  const inputStyle = [
    styles.input,
    { color: colors.foreground, borderColor: colors.input, borderRadius: colors.radius, backgroundColor: colors.background },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>Connect {info.label}</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Synkrave pushes your project to a repository in your own account. {info.tokenHelp} It is stored encrypted and
        you can disconnect at any time.
      </Text>

      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(info.tokenUrl).catch(() => undefined)}
        style={[styles.linkButton, { borderColor: colors.border, borderRadius: colors.radius }]}
      >
        <Feather name="external-link" size={16} color={colors.foreground} />
        <Text style={[styles.linkText, { color: colors.foreground }]}>{info.tokenLabel}</Text>
      </Pressable>

      {info.needsEmail ? (
        <TextInput
          value={email}
          onChangeText={setEmail}
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="Atlassian account email"
          placeholderTextColor={colors.mutedForeground}
          style={inputStyle}
        />
      ) : null}

      <TextInput
        value={token}
        onChangeText={setToken}
        editable={!busy}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Paste your token"
        placeholderTextColor={colors.mutedForeground}
        style={inputStyle}
      />

      {error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => onConnect(info.needsEmail ? { token: trimmedToken, email: trimmedEmail } : { token: trimmedToken })}
        style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: disabled ? 0.5 : 1 }]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Connect</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  title: { fontSize: 17, fontWeight: "700" },
  note: { fontSize: 13, lineHeight: 18 },
  linkButton: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, paddingHorizontal: 14, minHeight: 44 },
  linkText: { fontSize: 14, fontWeight: "600" },
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 16, minHeight: 44 },
  buttonText: { fontSize: 15, fontWeight: "600" },
});
