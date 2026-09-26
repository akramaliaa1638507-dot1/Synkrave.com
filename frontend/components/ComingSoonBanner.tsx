import { Feather } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * "Full-stack app generation" coming-soon notice.
 *
 * Previously this markup lived only inline in frontend/app/plans.tsx, so a visitor only ever
 * saw it if they navigated to /plans. Pulled out into its own component so it can also render
 * on the home screen (frontend/app/index.tsx) for every tier, right after the main tools —
 * one source of markup/copy for both places, no duplicated styles to drift out of sync.
 */
export function ComingSoonBanner() {
  const colors = useColors();

  return (
    <View style={[styles.card, { borderColor: colors.border }]}>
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
    marginTop: 4,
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
