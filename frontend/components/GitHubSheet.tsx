import { useEffect } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { GitHubConnectForm } from "@/components/GitHubConnectForm";
import { GitHubPushForm } from "@/components/GitHubPushForm";
import { useColors } from "@/hooks/useColors";
import { useGitHub } from "@/hooks/useGitHub";

/**
 * The "GitHub" sheet on a project: connect an account, then push the project to a repository.
 * It owns the useGitHub state and picks which form to show:
 *
 *   loading        a spinner
 *   load failed    the message and "Try again"
 *   not connected  GitHubConnectForm
 *   connected      GitHubPushForm
 *
 * Opening the sheet checks the connection again, and closing it clears old messages. It cannot
 * be closed while a request is running.
 */

export interface GitHubSheetProps {
  visible: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
}

export function GitHubSheet({ visible, onClose, projectId, projectName }: GitHubSheetProps) {
  const colors = useColors();
  const github = useGitHub();
  const { load, clearMessages } = github;
  const working = github.busy !== "none";

  useEffect(() => {
    if (visible) {
      void load();
    } else {
      clearMessages();
    }
  }, [visible, load, clearMessages]);

  const loading = github.status === "idle" || github.status === "loading";

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={() => (working ? undefined : onClose())}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {loading ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

            {github.status === "failed" ? (
              <View style={styles.failed}>
                <Text style={{ color: colors.destructive, fontSize: 14 }}>{github.error ?? "Couldn't check your GitHub connection."}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void load()}
                  style={[styles.retry, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
                >
                  <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Try again</Text>
                </Pressable>
              </View>
            ) : null}

            {github.status === "ready" && github.connection === null ? (
              <GitHubConnectForm busy={github.busy === "connecting"} error={github.error} onConnect={(token) => void github.connect(token)} />
            ) : null}

            {github.status === "ready" && github.connection !== null ? (
              <GitHubPushForm
                accountLogin={github.connection.accountLogin}
                projectName={projectName}
                busy={github.busy}
                error={github.error}
                result={github.lastResult}
                onPush={(options) => void github.exportProject(projectId, options)}
                onDisconnect={() => void github.disconnect()}
              />
            ) : null}
          </ScrollView>

          <Pressable accessibilityRole="button" disabled={working} onPress={onClose} style={[styles.close, { opacity: working ? 0.4 : 1 }]}>
            <Text style={{ color: colors.mutedForeground, fontWeight: "600" }}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: "rgba(0,0,0,0.6)", flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, maxHeight: "88%", paddingTop: 18, paddingHorizontal: 18, paddingBottom: 8 },
  content: { gap: 12, paddingBottom: 8 },
  spinner: { marginVertical: 24 },
  failed: { gap: 12 },
  retry: { alignItems: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 16 },
  close: { alignItems: "center", justifyContent: "center", minHeight: 44 },
});
