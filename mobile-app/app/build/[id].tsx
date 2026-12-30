import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BuildFixes } from "@/components/BuildFixes";
import { GitSheet } from "@/components/GitSheet";
import { useToast } from "@/components/ui/Toast";
import { VercelSheet } from "@/components/VercelSheet";
import { useVercelDeploy, type DeployTarget } from "@/hooks/useVercelDeploy";
import { useColors } from "@/hooks/useColors";
import { isApiError, userFacingMessage } from "@/lib/api";
import { deployBuild, downloadBuildZip, fetchBuild, fetchBuildDeployment, fetchBuildFile, fetchBuildName, fetchDeployErrors, proposeFix, pushBuildToGithub, type BuildJob, type ExportExtras } from "@/lib/buildApi";
import { goBack } from "@/lib/goBack";

const POLL_MS = 3000;

/** One Mode A build: progress while it runs, then its files. Then chat fixes, Deploy, Git (GitHub) and ZIP. */
export default function BuildScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [job, setJob] = useState<BuildJob | null>(null);
  const [name, setName] = useState("Build");
  const [error, setError] = useState<string | null>(null);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const wanted = useRef<string | null>(null);
  const [tab, setTab] = useState<"files" | "changes">("files");
  const [version, setVersion] = useState(0);

  const toast = useToast();
  const [sheet, setSheet] = useState<"deploy" | "git" | null>(null);
  const [extras, setExtras] = useState<ExportExtras | null>(null);
  const [zipping, setZipping] = useState(false);

  // A deployment that failed on Vercel, its log, and whether a fix is being asked for.
  const [failedId, setFailedId] = useState<string | null>(null);
  const [log, setLog] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);

  /** First tap reads the log, second tap asks for a fix from it. The fix still needs Accept. */
  const handleDeployError = async () => {
    if (failedId === null) return;
    setAsking(true);
    try {
      if (log === null || log.length === 0) {
        const lines = await fetchDeployErrors(id, failedId);
        setLog(lines);
        if (lines.length === 0) toast.info("No log", "Check your Vercel dashboard.");
      } else {
        await proposeFix(id, `The Vercel build failed. Fix the cause. Log:\n${log.join("\n")}`.slice(0, 1000));
        setFailedId(null);
        setTab("changes");
        setVersion((v) => v + 1);
      }
    } catch (e) {
      toast.error("Couldn't do that", userFacingMessage(e));
    }
    setAsking(false);
  };

  const target = useMemo<DeployTarget>(
    () => ({
      start: async (jobId) => {
        setFailedId(null);
        setLog(null);
        const data = await deployBuild(jobId);
        setExtras(data);
        return data.result;
      },
      check: (jobId, deploymentId) =>
        fetchBuildDeployment(jobId, deploymentId).catch((e: unknown) => {
          if (isApiError(e) && e.code === "vercel_build_failed") setFailedId(deploymentId);
          throw e;
        }),
    }),
    [],
  );
  const vercel = useVercelDeploy(target);
  const push = useCallback(
    async (options: Parameters<typeof pushBuildToGithub>[1]) => {
      const data = await pushBuildToGithub(id, options);
      setExtras(data);
      return data.result;
    },
    [id],
  );

  const downloadZip = async () => {
    setZipping(true);
    try {
      if ((await downloadBuildZip(id, name)) === "downloaded") toast.success("ZIP downloaded", "Look in your downloads.");
      else toast.info("Open synkrave.com to download", "ZIP download works in the browser for now.");
    } catch (e) {
      toast.error("Couldn't download ZIP", userFacingMessage(e));
    }
    setZipping(false);
  };

  // After Accept or Undo: close the open file (its text is old) and load the file list again.
  const filesChanged = () => {
    wanted.current = null;
    setOpenPath(null);
    setContent(null);
    setVersion((v) => v + 1);
  };

  // Ask again until the build ends. A failed request is shown and retried, never treated as a failed build.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let named = false;
    const poll = async () => {
      try {
        const next = await fetchBuild(id);
        if (!alive) return;
        setJob(next);
        setError(null);
        if (!named) {
          named = true;
          fetchBuildName(next.specId)
            .then((value) => alive && setName(value))
            .catch(() => {});
        }
        if (next.status === "completed" || next.status === "failed") return;
      } catch (e) {
        if (!alive) return;
        setError(userFacingMessage(e));
      }
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      alive = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [id, version]);

  const toggleFile = async (path: string) => {
    const next = openPath === path ? null : path;
    wanted.current = next;
    setOpenPath(next);
    setContent(null);
    if (next === null) return;
    let text: string;
    try {
      text = await fetchBuildFile(id, next);
    } catch (e) {
      text = `Couldn't open this file. ${userFacingMessage(e)}`;
    }
    if (wanted.current === next) setContent(text);
  };

  const card = { borderWidth: 1, padding: 14, backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius };
  const running = job !== null && (job.status === "pending" || job.status === "running");

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack("/projects")} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: "700" }}>{name}</Text>
      </View>

      {job?.status === "completed" ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[
            ...(job.target === "expo" ? [] : [{ label: "Deploy", icon: "globe" as const, off: false, press: () => setSheet("deploy") }]),
            { label: "Git", icon: "git-branch" as const, off: false, press: () => setSheet("git") },
            { label: "ZIP", icon: "download" as const, off: zipping, press: () => void downloadZip() },
          ].map((b) => (
            <Pressable
              key={b.label}
              accessibilityRole="button"
              disabled={b.off}
              onPress={b.press}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, paddingHorizontal: 14, minHeight: 40, opacity: b.off ? 0.5 : 1 }}
            >
              <Feather name={b.icon} size={16} color={colors.foreground} />
              <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 13 }}>{b.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {extras !== null && (extras.envVars.length > 0 || extras.warnings.length > 0) ? (
        <View style={[card, { gap: 8 }]}>
          {extras.envVars.length > 0 ? (
            <Text style={{ color: colors.foreground }}>Before it works, add these in your Vercel project (Settings, Environment Variables), then deploy again:</Text>
          ) : null}
          {extras.envVars.map((v) => (
            <Text key={v.name} selectable style={{ color: colors.foreground, fontSize: 13 }}>{`${v.name}${v.required ? " (needed)" : ""}  ${v.note}`}</Text>
          ))}
          {extras.warnings.map((w) => (
            <Text key={w} style={{ color: colors.destructive, fontSize: 13 }}>{w}</Text>
          ))}
        </View>
      ) : null}

      {job?.status === "completed" && failedId !== null ? (
        <View style={[card, { gap: 8 }]}>
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>The last deploy failed on Vercel.</Text>
          {log !== null && log.length > 0 ? (
            <Text selectable numberOfLines={12} style={{ color: colors.foreground, fontFamily: "monospace", fontSize: 12 }}>{log.join("\n")}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={asking}
            onPress={() => void handleDeployError()}
            style={{ borderWidth: 1, borderColor: colors.border, borderRadius: colors.radius, minHeight: 44, alignItems: "center", justifyContent: "center", opacity: asking ? 0.5 : 1 }}
          >
            <Text style={{ color: colors.foreground, fontWeight: "600" }}>
              {asking ? "Working..." : log !== null && log.length > 0 ? "Fix with AI (uses credits)" : "Show the error"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {error !== null ? <Text style={{ color: colors.destructive }}>{error}</Text> : null}
      {job === null && error === null ? <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} /> : null}

      {running ? (
        <View style={[card, { gap: 8 }]}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.foreground, textAlign: "center" }}>
            {job.groupsTotal > 0 ? `Building, step ${job.groupsDone} of ${job.groupsTotal}` : "Building your project"}
          </Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 13, textAlign: "center" }}>You can leave. It keeps going.</Text>
        </View>
      ) : null}

      {job?.status === "failed" ? (
        <View style={card}>
          <Text style={{ color: colors.destructive }}>{job.error?.message ?? "This build failed."}</Text>
        </View>
      ) : null}

      {job?.status === "completed" ? (
        <View accessibilityRole="tablist" style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border }}>
          {(["files", "changes"] as const).map((t) => (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              onPress={() => setTab(t)}
              style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderColor: tab === t ? colors.primary : "transparent" }}
            >
              <Text style={{ color: tab === t ? colors.primary : colors.mutedForeground }}>{t === "files" ? "Files" : "Changes"}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {job?.status === "completed" && tab === "changes" ? <BuildFixes key={version} jobId={id} onFilesChanged={filesChanged} /> : null}

      {job?.status === "completed" && tab === "files"
        ? job.files.map((file) => (
            <View key={file.path} style={[card, { gap: 10 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: openPath === file.path }}
                onPress={() => void toggleFile(file.path)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                <Feather name="file-text" size={16} color={colors.mutedForeground} />
                <Text style={{ flex: 1, color: colors.foreground }}>{file.path}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{`${(file.bytes / 1024).toFixed(1)} KB`}</Text>
              </Pressable>
              {openPath === file.path ? (
                content === null ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <ScrollView horizontal>
                    <Text selectable style={{ color: colors.foreground, fontFamily: "monospace", fontSize: 12 }}>{content}</Text>
                  </ScrollView>
                )
              ) : null}
            </View>
          ))
        : null}

      <GitSheet visible={sheet === "git"} onClose={() => setSheet(null)} projectId={id} projectName={name} push={push} />
      <VercelSheet visible={sheet === "deploy"} onClose={() => setSheet(null)} projectId={id} vercel={vercel} build />
    </ScrollView>
  );
}
