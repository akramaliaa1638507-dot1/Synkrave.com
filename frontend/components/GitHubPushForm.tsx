import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { isValidRepoName, suggestedRepoName, type GitHubExportOptions, type GitHubExportResult } from "@/lib/gitApi";
import type { GitHubBusy } from "@/hooks/useGitHub";

/**
 * Step two of "Push to GitHub": GitHub is connected, so pick a repository name and push.
 * It only draws and reports; the request is made by hooks/useGitHub.ts.
 *
 * The first push creates the repository (private unless "Public" is chosen). Pushing again to
 * the same name adds a commit, or says nothing changed. The visibility choice only matters when
 * the repository is created. A repository that was not made by Synkrave is refused by the server.
 */

export interface GitHubPushFormProps {
  accountLogin: string;
  projectName: string;
  busy: GitHubBusy;
  error: string | null;
  result: GitHubExportResult | null;
  onPush: (options: GitHubExportOptions) => void;
  onDisconnect: () => void;
}

function resultTitle(result: GitHubExportResult): string {
  if (result.unchanged) return "Already up to date";
  return result.created ? "Repository created and pushed" : "Pushed a new commit";
}

export function GitHubPushForm({ accountLogin, projectName, busy, error, result, onPush, onDisconnect }: GitHubPushFormProps) {
  const colors = useColors();
  const [repo, setRepo] = useState(() => suggestedRepoName(projectName));
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const working = busy !== "none";
  const valid = isValidRepoName(repo);
  const canOpen = result !== null && result.repoUrl.startsWith("https://github.com/");

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>Push to GitHub</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>Connected as @{accountLogin}</Text>

      <Text style={[styles.label, { color: colors.foreground }]}>Repository name</Text>
      <TextInput
        value={repo}
        onChangeText={setRepo}
        editable={!working}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.input,
          { color: colors.foreground, borderColor: valid ? colors.input : colors.destructive, borderRadius: colors.radius, backgroundColor: colors.background },
        ]}
      />
      {!valid ? (
        <Text style={[styles.note, { color: colors.destructive }]}>
          Use letters, digits, dots, dashes and underscores only. The name can't end in .git.
        </Text>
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
              <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 14 }}>Open on GitHub</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: working || !valid, busy: busy === "exporting" }}
        disabled={working || !valid}
        onPress={() => onPush({ repo: repo.trim(), visibility })}
        style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: working || !valid ? 0.5 : 1 }]}
      >
        {busy === "exporting" ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <View style={styles.row}>
            <Feather name="upload-cloud" size={16} color={colors.primaryForeground} />
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Push to GitHub</Text>
          </View>
        )}
      </Pressable>

      <Pressable accessibilityRole="button" disabled={working} onPress={onDisconnect} style={styles.disconnect}>
        {busy === "disconnecting" ? (
          <ActivityIndicator size="small" color={colors.mutedForeground} />
        ) : (
          <Text style={{ color: colors.mutedForeground, fontWeight: "600", fontSize: 13 }}>Disconnect GitHub</Text>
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
