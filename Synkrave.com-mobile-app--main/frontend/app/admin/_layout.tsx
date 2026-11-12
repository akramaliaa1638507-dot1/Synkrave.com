import { Stack } from "expo-router";
import { Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useSignedInUser } from "@/lib/session";

/**
 * Wraps every admin screen. The check here only hides the screens: the real enforcement is
 * requireRole("admin") on the backend, which re-reads the role from the database on every request.
 */
export default function AdminLayout() {
  const colors = useColors();
  const user = useSignedInUser();

  if (user.role !== "admin") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <Text style={{ color: colors.foreground }}>You don't have access to this page.</Text>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
  );
}
