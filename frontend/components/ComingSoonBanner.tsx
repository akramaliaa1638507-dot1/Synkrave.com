import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * Shared "Coming Soon" card, used on the home screen (prominent, right after the main
 * tools) and on the Plans screen (below the tier cards). Kept as one component so both
 * places always show the same copy and style — previously this markup was duplicated
 * inline in app/plans.tsx, which meant a future wording change could easily update one
 * copy and miss the other.
 */
export interface ComingSoonBannerProps {
  style?: ViewStyle;
}

export function ComingSoonBanner({ style }: ComingSoonBannerProps) {
  const colors = useColors();
  return (
    <View style={[styles.card, { borderColor: colors.border }, style]}>
      <View style={[styles.pill, { borderColor: colors.primary }]}>
        <Feather name="clock" size={11} color={colors.primary} />
        <Text style={[styles.pillText, { color: colors.primary }]}>COMING SOON</Text>
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Full-stack app generation</Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        Blueprints today, a complete generated codebase next — every tier here will carry forward once it ships.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pillText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 4,
  },
  body: {
    fontSize: 13,
    lineHeight: 18,
  },
});
