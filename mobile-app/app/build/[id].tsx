import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { userFacingMessage } from "@/lib/api";
import { fetchBuild, fetchBuildFile, fetchBuildName, type BuildJob } from "@/lib/buildApi";
import { goBack } from "@/lib/goBack";

const POLL_MS = 3000;

/** One Mode A build: progress while it runs, then its files. Chat fixes, Deploy, Git and ZIP are part B. */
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
  }, [id]);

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
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack("/projects")} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 22, fontWeight: "700" }}>{name}</Text>
      </View>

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

      {job?.status === "completed"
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
    </ScrollView>
  );
}
