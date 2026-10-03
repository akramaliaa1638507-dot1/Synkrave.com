import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BRAND } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { tierToneFor } from "@/lib/planDisplay";
import { useSignedInUser } from "@/lib/session";

/**
 * Top bar: brand, BETA badge, help button and the account avatar.
 *
 * Tapping the avatar goes straight to the full account screen (app/account.tsx) — there is
 * no intermediate dropdown/menu here anymore. Identity, plan details, and all account
 * actions (upgrade, sign out, sign out everywhere, delete account) live on that screen so
 * they're all visible in one tap, with nothing hidden behind a "see details" step.
 */
export interface HeaderProps {
  onHelpPress?: () => void;
}

function initialsOf(displayName: string | null, email: string): string {
  const name = displayName?.trim();
  if (name) {
    const parts = name.split(/\s+/).filter((part) => part !== "");
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    const letters = `${first}${last}`.toUpperCase();
    if (letters !== "") {
      return letters;
    }
  }
  return (email[0] ?? "?").toUpperCase();
}

export function Header({ onHelpPress }: HeaderProps) {
  const colors = useColors();
  const user = useSignedInUser();
  const tone = tierToneFor(user.tier, colors);

  return (
    <View style={styles.row}>
      <View style={styles.brandRow}>
                <Image 
          source={{ uri: "https://chatgpt.com/imagereference/image.png" }} 
          style={{ height: 36, width: 36, resizeMode: "contain" }} 
        />

        <Text accessibilityRole="header" style={[styles.brandName, { color: colors.foreground }]}>
          {BRAND.name}
        </Text>
      </View>

      <View style={styles.actions}>
        {onHelpPress ? (
          <Pressable
            accessibilityLabel="Help and support"
            accessibilityRole="button"
            onPress={onHelpPress}
            style={({ pressed }) => [
              styles.roundButton,
              { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Feather name="help-circle" size={18} color={colors.mutedForeground} />
          </Pressable>
        ) : null}

        <View style={[styles.betaPill, { borderColor: colors.border }]}>
          <View style={[styles.betaDot, { backgroundColor: colors.primary }]} />
          <Text style={[styles.betaText, { color: colors.mutedForeground }]}>BETA</Text>
        </View>

        <Pressable
          accessibilityLabel={`Open your account, signed in as ${user.email}`}
          accessibilityRole="button"
          onPress={() => router.push("/account")}
          style={({ pressed }) => [
            styles.avatar,
            { backgroundColor: colors.accent, borderColor: tone, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.avatarText, { color: colors.foreground }]}>
            {initialsOf(user.displayName, user.email)}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  brandMark: {
    alignItems: "center",
    borderRadius: 10,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  brandName: {
    fontFamily: "Inter_700Bold",
    fontSize: 19,
  },
  actions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  roundButton: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  betaPill: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    height: 32,
    paddingHorizontal: 11,
  },
  betaDot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  betaText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    letterSpacing: 1.6,
  },
  avatar: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 2,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  avatarText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
});
