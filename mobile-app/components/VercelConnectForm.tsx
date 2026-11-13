import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { VERCEL_INFO, isValidTeamId } from "@/lib/vercelApi";

/**
 * Step one of deploying a preview: paste a Vercel access token and, optionally, a team id. It only
 * draws and reports; the request is made by hooks/useVercelDeploy.ts and the token is checked by
 * the server (which also checks that the token can see the team).
 *
 * Leaving the team id empty deploys to the personal account.
 */

const MIN_TOKEN_CHARS = 8;

export interface VercelConnectFormProps {
  busy: boolean;
  error: string | null;
  onConnect: (input: { token: string; teamId?: string }) => void;
}

export function VercelConnectForm({ busy, error, onConnect }: VercelConnectFormProps) {
  const colors = useColors();
  const [token, setToken] = useState("");
  const [teamId, setTeamId] = useState("");
  const trimmedToken = token.trim();
  const trimmedTeam = teamId.trim();
  const teamValid = isValidTeamId(trimmedTeam);
  const ready = trimmedToken.length >= MIN_TOKEN_CHARS && teamValid;
  const disabled = busy || !ready;

  const inputStyle = (ok: boolean) => [
    styles.input,
    { color: colors.foreground, borderColor: ok ? colors.input : colors.destructive, borderRadius: colors.radius, backgroundColor: colors.background },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>Connect {VERCEL_INFO.label}</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Synkrave deploys a preview of your website to your own Vercel account. {VERCEL_INFO.tokenHelp} It is stored
        encrypted and you can disconnect at any time.
      </Text>

      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(VERCEL_INFO.tokenUrl).catch(() => undefined)}
        style={[styles.linkButton, { borderColor: colors.border, borderRadius: colors.radius }]}
      >
        <Feather name="external-link" size={16} color={colors.foreground} />
        <Text style={[styles.linkText, { color: colors.foreground }]}>{VERCEL_INFO.tokenLabel}</Text>
      </Pressable>

      <TextInput
        value={token}
        onChangeText={setToken}
        editable={!busy}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Paste your token"
        placeholderTextColor={colors.mutedForeground}
        style={inputStyle(true)}
      />

      <Text style={[styles.label, { color: colors.foreground }]}>Team ID (optional)</Text>
      <TextInput
        value={teamId}
        onChangeText={setTeamId}
        editable={!busy}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="team_… Leave empty for your personal account"
        placeholderTextColor={colors.mutedForeground}
        style={inputStyle(teamValid)}
      />
      {!teamValid ? (
        <Text style={[styles.note, { color: colors.destructive }]}>A team id looks like team_abc123.</Text>
      ) : null}

      {error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => onConnect(trimmedTeam === "" ? { token: trimmedToken } : { token: trimmedToken, teamId: trimmedTeam })}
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
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18 },
  linkButton: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, paddingHorizontal: 14, minHeight: 44 },
  linkText: { fontSize: 14, fontWeight: "600" },
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 16, minHeight: 44 },
  buttonText: { fontSize: 15, fontWeight: "600" },
});
