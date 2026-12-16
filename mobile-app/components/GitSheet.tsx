import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { GitConnectForm } from "@/components/GitConnectForm";
import { GitPushForm } from "@/components/GitPushForm";
import { useColors } from "@/hooks/useColors";
import { useGitRemote } from "@/hooks/useGitRemote";
import { GIT_PROVIDER_INFO, type GitProvider } from "@/lib/gitApi";

/**
 * The Git sheet on a project: choose GitHub or Bitbucket, connect the account, then push the
 * project to a repository. It owns one useGitRemote state per service and shows, for the chosen one:
 *
 *   loading        a spinner
 *   load failed    the message and "Try again"
 *   not connected  GitConnectForm
 *   connected      GitPushForm
 *
 * Opening the sheet (or switching service) checks that service's connection, and closing it clears
 * old messages. The sheet cannot be closed, and the service cannot be switched, while a request runs.
 */

const PROVIDERS: readonly GitProvider[] = ["github", "bitbucket"];

export interface GitSheetProps {
  visible: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  /** Set for a Mode A build: GitHub only, pushed by this function. */
  push?: Parameters<typeof useGitRemote>[1];
}

export function GitSheet({ visible, onClose, projectId, projectName, push }: GitSheetProps) {
  const colors = useColors();
  const [provider, setProvider] = useState<GitProvider>("github");
  const github = useGitRemote("github", push);
  const bitbucket = useGitRemote("bitbucket");

  const active = provider === "github" ? github : bitbucket;
  const info = GIT_PROVIDER_INFO[provider];
  const working = github.busy !== "none" || bitbucket.busy !== "none";

  const activeLoad = active.load;
  const clearGithub = github.clearMessages;
  const clearBitbucket = bitbucket.clearMessages;

  useEffect(() => {
    if (visible) {
      void activeLoad();
    } else {
      clearGithub();
      clearBitbucket();
    }
  }, [visible, activeLoad, clearGithub, clearBitbucket]);

  const loading = active.status === "idle" || active.status === "loading";

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={() => (working ? undefined : onClose())}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.tabs}>
            {(push ? PROVIDERS.slice(0, 1) : PROVIDERS).map((item) => {
              const selected = item === provider;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="tab"
                  accessibilityState={{ selected, disabled: working }}
                  disabled={working}
                  onPress={() => setProvider(item)}
                  style={[
                    styles.tab,
                    { borderColor: selected ? colors.primary : colors.border, borderRadius: colors.radius, backgroundColor: selected ? colors.background : "transparent" },
                  ]}
                >
                  <Text style={{ color: selected ? colors.primary : colors.mutedForeground, fontWeight: "600", fontSize: 14 }}>
                    {GIT_PROVIDER_INFO[item].label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {loading ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

            {active.status === "failed" ? (
              <View style={styles.failed}>
                <Text style={{ color: colors.destructive, fontSize: 14 }}>
                  {active.error ?? `Couldn't check your ${info.label} connection.`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void active.load()}
                  style={[styles.retry, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
                >
                  <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Try again</Text>
                </Pressable>
              </View>
            ) : null}

            {active.status === "ready" && active.connection === null ? (
              <GitConnectForm
                key={provider}
                provider={provider}
                busy={active.busy === "connecting"}
                error={active.error}
                onConnect={(input) => void active.connect(input)}
              />
            ) : null}

            {active.status === "ready" && active.connection !== null ? (
              <GitPushForm
                key={provider}
                provider={provider}
                accountLogin={active.connection.accountLogin}
                projectName={projectName}
                busy={active.busy}
                error={active.error}
                result={active.lastResult}
                onPush={(options) => void active.exportProject(projectId, options)}
                onDisconnect={() => void active.disconnect()}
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
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, maxHeight: "90%", paddingTop: 18, paddingHorizontal: 18, paddingBottom: 8, gap: 12 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1, minHeight: 44 },
  content: { gap: 12, paddingBottom: 8 },
  spinner: { marginVertical: 24 },
  failed: { gap: 12 },
  retry: { alignItems: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 16 },
  close: { alignItems: "center", justifyContent: "center", minHeight: 44 },
});
