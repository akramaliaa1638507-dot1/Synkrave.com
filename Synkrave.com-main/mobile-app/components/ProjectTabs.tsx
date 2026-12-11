import { Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * The tab row of the project screen. One part of the project at a time, so a phone is never one
 * long page. A small dot on a tab means something there waits for the person.
 */
export type ProjectTab = "blueprint" | "chat" | "check" | "history";

const TABS: readonly { id: ProjectTab; label: string }[] = [
  { id: "blueprint", label: "Blueprint" },
  { id: "chat", label: "Chat" },
  { id: "check", label: "Check" },
  { id: "history", label: "History" },
];

export function ProjectTabs({
  active,
  onChange,
  attention,
}: {
  active: ProjectTab;
  onChange: (tab: ProjectTab) => void;
  /** Tabs that show a dot. */
  attention?: readonly ProjectTab[];
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.row, { borderColor: colors.border }]}>
      {TABS.map((tab) => {
        const selected = tab.id === active;
        const dot = attention?.includes(tab.id) === true && !selected;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(tab.id)}
            style={[styles.tab, { borderColor: selected ? colors.primary : "transparent" }]}
          >
            <Text
              style={[
                styles.label,
                { color: selected ? colors.primary : colors.mutedForeground, fontFamily: selected ? "Inter_600SemiBold" : "Inter_500Medium" },
              ]}
            >
              {tab.label}
            </Text>
            {dot ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: 1, flexDirection: "row" },
  tab: { alignItems: "center", borderBottomWidth: 2, flex: 1, flexDirection: "row", gap: 4, justifyContent: "center", minHeight: 44 },
  label: { fontSize: 14 },
  dot: { borderRadius: 999, height: 6, width: 6 },
});
