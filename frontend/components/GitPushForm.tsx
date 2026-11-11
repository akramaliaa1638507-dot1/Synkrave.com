import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import type { GitRemoteBusy } from "@/hooks/useGitRemote";
import {
  GIT_PROVIDER_INFO,
  isValidRepoName,
  suggestedRepoName,
  type GitExportOptions,
  type GitExportResult,
  type GitProvider,
} from "@/lib/gitApi";

/**
 * Step two of pushing to GitHub or Bitbucket: the account is connected, so pick a repository name
 * and push. It only draws and reports; the request is made by hooks/useGitRemote.ts.
 *
 * The first push creates the repository (private unless "Public" is chosen). Pushing again to the
 * same name adds a commit, or says nothing changed. A repository that was not made by Synkrave is
 * refused by the server. Bitbucket also shows an optional workspace box.
 */

export interface GitPushFormProps {
  provider: GitProvider;
  accountLogin: string;
  projectName: string;
  busy: GitRemoteBusy;
  error: string | null;
  result: GitExportResult | null;
  onPush: (options: GitExportOptions) => void;
  onDisconnect: () => void;
}

function resultTitle(result: GitExportResult): string {
  if (result.unchanged) return "Already up to date";
  return result.created ? "Repository created and pushed" : "Pushed a new commit";
}

export function GitPushForm({ provider, accountLogin, projectName, busy, error, result, onPush, onDisconnect }: GitPushFormProps) {
  const colors = useColors();
  const info = GIT_PROVIDER_INFO[provider];
  const [repo, setRepo] = useState(() => suggestedRepoName(projectName));
  const [workspace, setWorkspace] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const working = busy !== "none";
  const valid = isValidRepoName(provider, repo);
  const canOpen = result !== null && result.repoUrl.startsWith(info.repoUrlPrefix);

  const inputStyle = (ok: boolean) => [
    styles.input,
    { color: colors.foreground, borderColor: ok ? colors.input : colors.destructive, borderRadius: colors.radius, backgroundColor: colors.background },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>Push to {info.label}</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>Connected as @{accountLogin}</Text>

      <Text style={[styles.label, { color: colors.foreground }]}>Repository name</Text>
      <TextInput
        value={repo}
        onChangeText={setRepo}
        editable={!working}
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle(valid)}
      />
      {!valid ? (
        <Text style={[styles.note, { color: colors.destructive }]}>
          {provider === "bitbucket"
            ? "Use lowercase letters, digits, dots, dashes and underscores only."
            : "Use letters, digits, dots, dashes and underscores only. The name can't end in .git."}
        </Text>
      ) : null}

      {info.supportsWorkspace ? (
        <>
          <Text style={[styles.label, { color: colors.foreground }]}>Workspace (optional)</Text>
          <TextInput
            value={workspace}
            onChangeText={setWorkspace}
            editable={!working}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Leave empty to use your own workspace"
            placeholderTextColor={colors.mutedForeground}
            style={inputStyle(true)}
          />
        </>
      ) : null}

      <View style={styles.row}>
        {(["private", "public"] as const).map((option) => {
          const selected = visibility === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: working }}
              disabled={working}
              onPress={() => setVisibility(option)}
              style={[
                styles.choice,
                { borderColor: selected ? colors.primary : colors.border, borderRadius: colors.radius, backgroundColor: selected ? colors.background : "transparent" },
              ]}
            >
              <Text style={{ color: selected ? colors.primary : colors.mutedForeground, fontWeight: "600", fontSize: 14 }}>
                {option === "private" ? "Private" : "Public"}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Applies when the repository is first created. Pushing again to the same name only adds a commit.
      </Text>

      {error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{error}</Text> : null}

      {result !== null ? (
        <View style={[styles.result, { borderColor: colors.border, borderRadius: colors.radius, backgroundColor: colors.background }]}>
          <Text style={[styles.label, { color: colors.foreground }]}>{resultTitle(result)}</Text>
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {result.owner}/{result.repo} · {result.branch}
          </Text>
          {canOpen ? (
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(result.repoUrl).catch(() => undefined)} style={styles.openLink}>
              <Feather name="external-link" size={15} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 14 }}>Open on {info.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: working || !valid, busy: busy === "exporting" }}
        disabled={working || !valid}
        onPress={() => onPush({ repo: repo.trim(), visibility, ...(info.supportsWorkspace ? { workspace: workspace.trim() } : {}) })}
        style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: working || !valid ? 0.5 : 1 }]}
      >
        {busy === "exporting" ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <View style={styles.row}>
            <Feather name="upload-cloud" size={16} color={colors.primaryForeground} />
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Push to {info.label}</Text>
          </View>
        )}
      </Pressable>

      <Pressable accessibilityRole="button" disabled={working} onPress={onDisconnect} style={styles.disconnect}>
        {busy === "disconnecting" ? (
          <ActivityIndicator size="small" color={colors.mutedForeground} />
        ) : (
          <Text style={{ color: colors.mutedForeground, fontWeight: "600", fontSize: 13 }}>Disconnect {info.label}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 17, fontWeight: "700" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18 },
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  choice: { flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1, minHeight: 44 },
  result: { borderWidth: 1, padding: 12, gap: 4 },
  openLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 4, minHeight: 32 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 16, minHeight: 44 },
  buttonText: { fontSize: 15, fontWeight: "600" },
  disconnect: { alignItems: "center", justifyContent: "center", minHeight: 40 },
});
