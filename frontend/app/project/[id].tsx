import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EditPanel } from "@/components/EditPanel";
import { GitHubSheet } from "@/components/GitHubSheet";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { useToast } from "@/components/ui/Toast";
import { useColors } from "@/hooks/useColors";
import { useProjectEdit } from "@/hooks/useProjectEdit";
import { useProjectZipDownload } from "@/hooks/useProjectZipDownload";
import { api, isUnauthenticated, userFacingMessage, type GenerateResult } from "@/lib/api";
import { useSignedInUser } from "@/lib/session";

/**
 * One saved project: the latest blueprint plus the chat-edit box. Reached from app/projects.tsx.
 * An archived project is read-only here until it is restored.
 */

const openPlans = () => router.push("/plans");

export default function ProjectScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const user = useSignedInUser();
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = Array.isArray(id) ? id[0] : id;

  const editing = useProjectEdit({ onUpgrade: openPlans });
  const zip = useProjectZipDownload();
  const [restoring, setRestoring] = useState(false);
  const [githubOpen, setGithubOpen] = useState(false);
  const { state } = editing;

  useEffect(() => {
    if (projectId) {
      void editing.load(projectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const result = useMemo<GenerateResult | null>(
    () => (state.blueprint === null ? null : { usable: true, blueprint: state.blueprint }),
    [state.blueprint],
  );

  const canEditByChat = user.plan.limit.kind === "monthly";
  const archived = state.projectStatus === "archived";

  const restore = async () => {
    if (!projectId || restoring) return;
    setRestoring(true);
    try {
      await api.projects.update(projectId, { status: "active" });
      toast.success("Project restored");
      await editing.load(projectId);
    } catch (e) {
      if (!isUnauthenticated(e)) toast.error("Couldn't restore project", userFacingMessage(e));
    } finally {
      setRestoring(false);
    }
  };

  const loading = state.status === "opening" && state.blueprint === null;
  const loadFailed = state.status === "failed" && state.projectId === null;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}
    >
      <View style={styles.topRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>
          {state.projectName ?? "Project"}
        </Text>
        {result !== null ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Push project to GitHub"
              onPress={() => setGithubOpen(true)}
              hitSlop={8}
              style={[styles.zipButton, { borderColor: colors.border, borderRadius: colors.radius }]}
            >
              <Feather name="github" size={16} color={colors.foreground} />
              <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 13 }}>GitHub</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Download project as ZIP"
              disabled={zip.busy}
              onPress={() => projectId && void zip.download(projectId, state.projectName ?? "project")}
              hitSlop={8}
              style={[styles.zipButton, { borderColor: colors.border, borderRadius: colors.radius, opacity: zip.busy ? 0.5 : 1 }]}
            >
              {zip.busy ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Feather name="download" size={16} color={colors.foreground} />
              )}
              <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 13 }}>ZIP</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} /> : null}

      {loadFailed ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
          <Text style={{ color: colors.destructive }}>{state.error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => projectId && void editing.load(projectId)}
            style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
          >
            <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {result !== null ? (
        <>
          {archived ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
              <Text style={{ color: colors.mutedForeground, flex: 1 }}>This project is archived. Restore it to edit it.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={restoring}
                onPress={() => void restore()}
                style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: restoring ? 0.5 : 1 }]}
              >
                {restoring ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Restore</Text>
                )}
              </Pressable>
            </View>
          ) : null}

          <OutputWorkspace status="succeeded" result={result} error={null} startedAt={null} />

          {!archived ? (
            <EditPanel
              state={state}
              canEdit={canEditByChat}
              onSubmit={(instruction) => void editing.edit(instruction)}
              onUpgradePress={openPlans}
            />
          ) : null}
        </>
      ) : null}

      {result !== null && projectId ? (
        <GitHubSheet
          visible={githubOpen}
          onClose={() => setGithubOpen(false)}
          projectId={projectId}
          projectName={state.projectName ?? "project"}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 22, fontWeight: "700", flex: 1 },
  card: { borderWidth: 1, padding: 16, gap: 12, flexDirection: "row", alignItems: "center" },
  zipButton: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, paddingHorizontal: 12, minHeight: 36 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 16, minHeight: 44 },
});
