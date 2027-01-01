import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { passkeysSupported } from "@/lib/passkey";
import { useSession } from "@/lib/session";

type Tab = "create" | "projects" | "account" | "menu";

/**
 * The bottom bar on the main screens: Create, Projects, Account and Menu. Create, Projects and
 * Account replace the current screen, so the bar does not stack. Menu opens a small sheet with
 * Plans and Log out.
 */
export function BottomTabBar({ active }: { active: Tab }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { logout } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  const tabs: { key: Tab; label: string; icon: keyof typeof Feather.glyphMap; go?: () => void }[] = [
    { key: "create", label: "Create", icon: "star", go: () => router.replace("/") },
    { key: "projects", label: "Projects", icon: "folder", go: () => router.replace("/projects") },
    { key: "account", label: "Account", icon: "user", go: () => router.replace("/account") },
    { key: "menu", label: "Menu", icon: "menu", go: () => setMenuOpen(true) },
  ];

  return (
    <>
      <View
        accessibilityRole="tablist"
        style={[styles.bar, { borderTopColor: colors.border, backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, 6) }]}
      >
        {tabs.map((tab) => {
          const on = tab.key === active;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tab.label}
              onPress={tab.go}
              style={styles.tab}
            >
              <Feather name={tab.icon} size={20} color={on ? colors.foreground : colors.mutedForeground} />
              <Text style={{ fontSize: 11, marginTop: 2, color: on ? colors.foreground : colors.mutedForeground, fontWeight: on ? "600" : "400" }}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: colors.background, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMenuOpen(false);
              router.push("/plans");
            }}
            style={styles.row}
          >
            <Text style={{ color: colors.foreground, fontSize: 16 }}>Plans</Text>
          </Pressable>
          {passkeysSupported() ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                router.push("/passkeys" as never);
              }}
              style={styles.row}
            >
              <Text style={{ color: colors.foreground, fontSize: 16 }}>Passkeys</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMenuOpen(false);
              void logout();
            }}
            style={styles.row}
          >
            <Text style={{ color: colors.foreground, fontSize: 16 }}>Log out</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 4 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8 },
  row: { paddingVertical: 16, paddingHorizontal: 20 },
});
