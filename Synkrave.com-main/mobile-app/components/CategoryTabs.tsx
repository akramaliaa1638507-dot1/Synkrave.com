import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORY_COPY } from "@/constants/categoryCopy";
import { useColors } from "@/hooks/useColors";
import type { BlueprintKind, TemplateCategory } from "@/lib/api";

/**
 * The switch between blueprint kinds. Six fit on two rows on a phone. The categories come from
 * the server. This only draws them and reports the tap. Switching while a run is in flight is
 * blocked by the parent through `disabled`.
 */

export interface CategoryTabsProps {
  categories: readonly TemplateCategory[];
  active: BlueprintKind;
  onChange: (category: BlueprintKind) => void;
  disabled?: boolean;
}

export function CategoryTabs({ categories, active, onChange, disabled = false }: CategoryTabsProps) {
  const colors = useColors();

  return (
    <View accessibilityRole="tablist" style={styles.row}>
      {categories.map((category) => {
        const selected = category.id === active;
        const label = CATEGORY_COPY[category.id]?.tab ?? category.label;
        return (
          <Pressable
            key={category.id}
            accessibilityLabel={category.label}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(category.id)}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: selected ? colors.primary : colors.card,
                borderColor: selected ? colors.primary : colors.border,
                opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Feather
              name={category.icon as keyof typeof Feather.glyphMap}
              size={18}
              color={selected ? colors.primaryForeground : colors.mutedForeground}
            />
            <Text
              numberOfLines={2}
              style={[styles.label, { color: selected ? colors.primaryForeground : colors.foreground }]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexBasis: "30%",
    flexGrow: 1,
    gap: 6,
    minWidth: 96,
    paddingHorizontal: 6,
    paddingVertical: 12,
  },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 13, textAlign: "center" },
});
