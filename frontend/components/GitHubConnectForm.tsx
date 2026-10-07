import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * Step one of "Push to GitHub": paste a GitHub access token. It only draws and reports; the
 * request is made by hooks/useGitHub.ts and the token is checked by the server.
 *
 * The link opens GitHub's "new classic token" page with the repo permission already ticked.
 * The person still has to scroll down there and press "Generate token".
 */

const NEW_TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo&description=Synkrave";
const MIN_TOKEN_CHARS = 8;

export interface GitHubConnectFormProps {
  busy: boolean;
  error: string | null;
  onConnect: (token: string) => void;
}

export function GitHubConnectForm({ busy, error, onConnect }: GitHubConnectFormProps) {
  const colors = useColors();
  const [token, setToken] = useState("");
  const trimmed = token.trim();
  const disabled = busy || trimmed.length < MIN_TOKEN_CHARS;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>Connect GitHub</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Synkrave pushes your project to a repository in your own account. Create a token that has the
        repo permission, then paste it here. It is stored encrypted and you can disconnect at any time.
      </Text>

      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(NEW_TOKEN_URL).catch(() => undefined)}
        style={[styles.linkButton, { borderColor: colors.border, borderRadius: colors.radius }]}
      >
        <Feather name="external-link" size={16} color={colors.foreground} />
        <Text style={[styles.linkText, { color: colors.foreground }]}>Create a token on GitHub</Text>
      </Pressable>

      <TextInput
        value={token}
        onChangeText={setToken}
        editable={!busy}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Paste your token (ghp_…)"
        placeholderTextColor={colors.mutedForeground}
        style={[
          styles.input,
          { color: colors.foreground, borderColor: colors.input, borderRadius: colors.radius, backgroundColor: colors.background },
        ]}
      />

      {error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => onConnect(trimmed)}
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
