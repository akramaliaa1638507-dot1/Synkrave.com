import { Feather } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomTabBar } from "@/components/BottomTabBar";
import { BuildList } from "@/components/BuildList";
import { useToast } from "@/components/ui/Toast";
import { useColors } from "@/hooks/useColors";
import { api, isUnauthenticated, userFacingMessage, type ProjectSummary } from "@/lib/api";
import { goBack } from "@/lib/goBack";

/**
 * The person's saved projects (blueprints saved for chat edits), newest first.
 * Active and Archived are two tabs. Tapping a row opens app/project/[id].tsx.
 * Archiving only hides a project from the Active tab and blocks edits until it is restored.
 */

type Filter = "active" | "archived";
type LoadState = "loading" | "ready" | "failed";

const KIND_LABEL: Record<string, string> = { website: "Website", automation: "Automation", agent: "Agent" };

function whenText(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function ProjectsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [filter, setFilter] = useState<Filter>("active");
  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(
    async (next: Filter) => {
      const id = ++requestId.current;
      setState("loading");
      setError(null);
      try {
        const rows = await api.projects.list(next);
        if (id !== requestId.current) return;
        setItems(rows);
        setState("ready");
      } catch (e) {
        if (id !== requestId.current || isUnauthenticated(e)) return;
        setError(userFacingMessage(e));
        setState("failed");
      }
    },
    [],
  );

  // Reload whenever the screen is shown again, so edits made on the project screen show up here.
  useFocusEffect(
    useCallback(() => {
      void load(filter);
      return () => {
        requestId.current += 1;
      };
    }, [load, filter]),
  );

  const toggleArchive = async (project: ProjectSummary) => {
    if (busyId !== null) return;
    setBusyId(project.id);
    try {
      await api.projects.update(project.id, { status: project.status === "active" ? "archived" : "active" });
      setItems((current) => current.filter((row) => row.id !== project.id));
      toast.success(project.status === "active" ? "Project archived" : "Project restored");
    } catch (e) {
      if (!isUnauthenticated(e)) toast.error("Couldn't update project", userFacingMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const tab = (value: Filter, label: string) => {
    const selected = filter === value;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => setFilter(value)}
        style={[
          styles.tab,
          { borderRadius: colors.radius, backgroundColor: selected ? colors.accent : "transparent", borderColor: colors.border },
        ]}
      >
        <Text style={{ color: selected ? colors.accentForeground : colors.mutedForeground, fontWeight: "600" }}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 40, gap: 16 }}
      >
        <View style={styles.topRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack()} hitSlop={12}>
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.title, { color: colors.foreground }]}>My projects</Text>
        </View>

        <View style={styles.tabs}>
          {tab("active", "Active")}
          {tab("archived", "Archived")}
        </View>

        {filter === "active" ? <BuildList /> : null}

        {state === "loading" ? <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} /> : null}

        {state === "failed" ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}>
            <Text style={{ color: colors.destructive }}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void load(filter)}
              style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
            >
              <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {state === "ready" && items.length === 0 ? (
          <Text style={{ color: colors.mutedForeground, marginTop: 8 }}>
            {filter === "active"
              ? "No projects yet. Generate a blueprint and it shows up here."
              : "Nothing archived."}
          </Text>
        ) : null}

        {state === "ready"
          ? items.map((project) => (
              <Pressable
                key={project.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${project.name}`}
                onPress={() => router.push(`/project/${project.id}`)}
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>
                    {project.name}
                  </Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
                    {project.kind !== null ? (KIND_LABEL[project.kind] ?? project.kind) : "Older format (not editable)"}
                    {project.revision !== null ? ` · v${project.revision}` : ""}
                    {` · ${whenText(project.updatedAt)}`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={project.status === "active" ? `Archive ${project.name}` : `Restore ${project.name}`}
                  disabled={busyId !== null}
                  onPress={() => void toggleArchive(project)}
                  hitSlop={10}
                  style={{ opacity: busyId !== null ? 0.5 : 1, padding: 6 }}
                >
                  {busyId === project.id ? (
                    <ActivityIndicator size="small" color={colors.mutedForeground} />
                  ) : (
                    <Feather name={project.status === "active" ? "archive" : "rotate-ccw"} size={18} color={colors.mutedForeground} />
                  )}
                </Pressable>
              </Pressable>
            ))
          : null}
      </ScrollView>
    )
      <BottomTabBar active="projects" />
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 22, fontWeight: "700" },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { paddingVertical: 8, paddingHorizontal: 16, borderWidth: 1, minHeight: 40, justifyContent: "center" },
  card: { borderWidth: 1, padding: 16, gap: 12, flexDirection: "row", alignItems: "center" },
  name: { fontSize: 16, fontWeight: "600" },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 16, minHeight: 44 },
});
