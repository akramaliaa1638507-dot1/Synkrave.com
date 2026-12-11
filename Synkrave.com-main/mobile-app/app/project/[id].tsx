import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EditPanel } from "@/components/EditPanel";
import { GitSheet } from "@/components/GitSheet";
import { OutputWorkspace } from "@/components/outputWorkspace";
import { ProjectTabs, type ProjectTab } from "@/components/ProjectTabs";
import { useToast } from "@/components/ui/Toast";
import { VercelSheet } from "@/components/VercelSheet";
import { CATEGORY_COPY } from "@/constants/categoryCopy";
import { useColors } from "@/hooks/useColors";
import { useProjectEdit } from "@/hooks/useProjectEdit";
import { useProjectZipDownload } from "@/hooks/useProjectZipDownload";
import { useVercelDeploy } from "@/hooks/useVercelDeploy";
import { api, isUnauthenticated, userFacingMessage, type GenerateResult } from "@/lib/api";
import { goBack } from "@/lib/goBack";
import { useSignedInUser } from "@/lib/session";
import { canDeployToVercel } from "@/lib/vercelApi";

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
  const [gitOpen, setGitOpen] = useState(false);
  const [vercelOpen, setVercelOpen] = useState(false);
  const [tab, setTab] = useState<ProjectTab>("blueprint");
  const vercel = useVercelDeploy();
  const { state } = editing;

  useEffect(() => {
    setTab("blueprint");
    if (projectId) {
      void editing.load(projectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // A preview belongs to one project. Opening another project must not show the last one's link.
  const clearVercel = vercel.clearMessages;
  useEffect(() => {
    clearVercel();
  }, [projectId, clearVercel]);

  const result = useMemo<GenerateResult | null>(
    () => (state.blueprint === null ? null : { usable: true, blueprint: state.blueprint }),
    [state.blueprint],
  );

  const canEditByChat = user.plan.limit.kind === "monthly";
  const archived = state.projectStatus === "archived";
  // Only website projects can be previewed. The server enforces the same rule.
  const canPreview = canDeployToVercel(state.blueprint);
  const previewBusy = vercel.busy === "deploying" || vercel.busy === "checking";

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

  const waitingPreview = state.turns.some((turn) => turn.status === "preview" || turn.status === "saving");
  const kindLabel = state.kind === null ? null : (CATEGORY_COPY[state.kind]?.tab ?? state.kind);

  const loading = state.status === "opening" && state.blueprint === null;
  const loadFailed = state.status === "failed" && state.projectId === null;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}
    >
      <View style={styles.topRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack("/projects")} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>
          {state.projectName ?? "Project"}
        </Text>
        {result !== null ? (
          <>
            {canPreview ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Deploy a preview of this website to Vercel"
                onPress={() => setVercelOpen(true)}
                hitSlop={8}
                style={[styles.zipButton, { borderColor: colors.border, borderRadius: colors.radius }]}
              >
                {previewBusy ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Feather name={vercel.deployment?.ready ? "check-circle" : "globe"} size={16} color={colors.foreground} />
                )}
                <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 13 }}>Preview</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Push project to GitHub or Bitbucket"
              onPress={() => setGitOpen(true)}
              hitSlop={8}
              style={[styles.zipButton, { borderColor: colors.border, borderRadius: colors.radius }]}
            >
              <Feather name="git-branch" size={16} color={colors.foreground} />
              <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 13 }}>Git</Text>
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

      {result !== null ? (
        <View style={styles.badges}>
          {kindLabel !== null ? (
            <Text style={[styles.badge, { color: colors.mutedForeground, borderColor: colors.border }]}>{kindLabel}</Text>
          ) : null}
          {state.revision !== null ? (
            <Text style={[styles.badge, { color: colors.mutedForeground, borderColor: colors.border }]}>v{state.revision}</Text>
          ) : null}
        </View>
      ) : null}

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

          <ProjectTabs active={tab} onChange={setTab} attention={waitingPreview ? ["chat"] : []} />

          {tab === "blueprint" ? (
            <OutputWorkspace status="succeeded" result={result} error={null} startedAt={null} />
          ) : null}

          {tab !== "blueprint" && archived ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
              <Text style={{ color: colors.mutedForeground, flex: 1 }}>
                {tab === "chat" ? "Restore this project to ask for changes." : "Restore this project to use this tab."}
              </Text>
            </View>
          ) : null}

          {tab !== "blueprint" && !archived ? (
            <EditPanel
              view={tab}
              state={state}
              canEdit={canEditByChat}
              onAsk={(instruction) => void editing.ask(instruction)}
              onAccept={(turnId) => void editing.accept(turnId)}
              onReject={(turnId) => void editing.reject(turnId)}
              onRunAgain={(turnId) => void editing.runAgain(turnId)}
              onUpgradePress={openPlans}
              onFix={editing.askFix}
              onFixStarted={() => setTab("chat")}
            />
          ) : null}
        </>
      ) : null}

      {result !== null && projectId ? (
        <GitSheet
          visible={gitOpen}
          onClose={() => setGitOpen(false)}
          projectId={projectId}
          projectName={state.projectName ?? "project"}
        />
      ) : null}

      {result !== null && projectId && canPreview ? (
        <VercelSheet visible={vercelOpen} onClose={() => setVercelOpen(false)} projectId={projectId} vercel={vercel} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", gap: 8, marginTop: -8 },
  badge: { borderRadius: 999, borderWidth: 1, fontSize: 12, paddingHorizontal: 10, paddingVertical: 3 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 22, fontWeight: "700", flex: 1 },
  card: { borderWidth: 1, padding: 16, gap: 12, flexDirection: "row", alignItems: "center" },
  zipButton: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, paddingHorizontal: 12, minHeight: 36 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 16, minHeight: 44 },
});
