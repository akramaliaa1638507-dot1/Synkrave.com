import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useModeA } from "@/hooks/useModeA";
import { userFacingMessage } from "@/lib/api";
import { TARGET_LABEL, fetchBuilds, type BuildSummary } from "@/lib/buildApi";

const STATUS_LABEL = { pending: "Waiting", running: "Building", completed: "Ready", failed: "Failed" } as const;

/** The tester's builds, above the blueprint list in My projects. Draws nothing for everyone else. */
export function BuildList() {
  const colors = useColors();
  const available = useModeA();
  const [builds, setBuilds] = useState<BuildSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!available) return;
      let alive = true;
      fetchBuilds()
        .then((rows) => {
          if (!alive) return;
          setBuilds(rows);
          setError(null);
        })
        .catch((e) => alive && setError(userFacingMessage(e)));
      return () => {
        alive = false;
      };
    }, [available]),
  );

  if (!available || (builds.length === 0 && error === null)) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.mutedForeground, fontWeight: "600" }}>Builds</Text>
      {error !== null ? <Text style={{ color: colors.destructive }}>{error}</Text> : null}
      {builds.map((build) => (
        <Pressable
          key={build.id}
          accessibilityRole="button"
          accessibilityLabel={`Open ${build.name}`}
          onPress={() => router.push(`/build/${build.id}`)}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, padding: 16, backgroundColor: colors.card, borderColor: colors.border, borderRadius: colors.radius }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>{build.name}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{`${TARGET_LABEL[build.target]} · ${STATUS_LABEL[build.status]}`}</Text>
          </View>
          {build.status === "pending" || build.status === "running" ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        </Pressable>
      ))}
    </View>
  );
}
