import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * "Full-stack app generation" coming-soon notice.
 *
 * Previously this markup lived only inline in mobile-app/app/plans.tsx, so a visitor only ever
 * saw it if they navigated to /plans. Pulled out into its own component so it can also render
 * on the home screen (mobile-app/app/index.tsx) for every tier, right after the main tools —
 * one source of markup/copy for both places, no duplicated styles to drift out of sync.
 *
 * The copy deliberately makes no promise about dates or which plans will include the feature.
 */
export function ComingSoonBanner() {
  const colors = useColors();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderLeftColor: colors.primary,
        },
      ]}
    >
      <View style={[styles.pill, { borderColor: colors.primary }]}>
        <Feather name="clock" size={11} color={colors.primary} />
        <Text style={[styles.pillText, { color: colors.primary }]}>COMING SOON</Text>
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Full-stack app generation</Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        Go from a blueprint to a complete, working codebase. We're building it now.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 8,
    marginTop: 8,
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
    fontSize: 16,
    fontWeight: "700",
    marginTop: 2,
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
  },
});
