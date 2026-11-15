import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORY_COPY } from "@/constants/categoryCopy";
import { useColors } from "@/hooks/useColors";
import type { BlueprintKind, TemplateCategory } from "@/lib/api";

/**
 * The line under the prompt box that says what the prompt looks like:
 *   checking   "Checking what this is..."
 *   sure       "Looks like Website . Change"   (or "Building: Website . Change" after the person chose)
 *   choose     the kinds as buttons, with "Not sure what this is. What are you building?"
 *              when the server could not tell, or "What are you building?" after Change.
 * The kinds come from the server's category list. Same wording as the website
 * (web-frontend/components/home/kind-line.tsx).
 */
export type KindLineMode = "checking" | "sure" | "choose";

export interface KindLineProps {
  mode: KindLineMode;
  kind: BlueprintKind | null;
  /** The person picked the kind, it was not detected. */
  chosen: boolean;
  /** The server could not tell, so the question is "Not sure...". */
  unsure: boolean;
  categories: readonly TemplateCategory[];
  onChange: () => void;
  onChoose: (kind: BlueprintKind) => void;
}

export function KindLine({ mode, kind, chosen, unsure, categories, onChange, onChoose }: KindLineProps) {
  const colors = useColors();

  if (mode === "checking") {
    return (
      <Text accessibilityLiveRegion="polite" style={[styles.text, { color: colors.mutedForeground }]}>
        Checking what this is...
      </Text>
    );
  }

  if (mode === "choose") {
    return (
      <View style={styles.chooseWrap}>
        <Text accessibilityLiveRegion="polite" style={[styles.text, { color: colors.mutedForeground }]}>
          {unsure ? "Not sure what this is. What are you building?" : "What are you building?"}
        </Text>
        <View style={styles.chips}>
          {categories.map((category) => {
            const selected = category.id === kind;
            return (
              <Pressable
                key={category.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onChoose(category.id)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: colors.card,
                    borderColor: selected ? colors.primary : colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: selected ? colors.primary : colors.foreground }]}>
                  {CATEGORY_COPY[category.id]?.tab ?? category.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  return (
    <Text style={[styles.text, { color: colors.mutedForeground }]}>
      {chosen ? "Building: " : "Looks like "}
      <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>
        {kind === null ? "" : (CATEGORY_COPY[kind]?.tab ?? kind)}
      </Text>
      {" . "}
      <Text accessibilityRole="button" onPress={onChange} style={{ color: colors.primary }}>
        Change
      </Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: "Inter_400Regular", fontSize: 13, paddingHorizontal: 4 },
  chooseWrap: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, minHeight: 36, justifyContent: "center", paddingHorizontal: 12 },
  chipText: { fontFamily: "Inter_500Medium", fontSize: 13 },
});
