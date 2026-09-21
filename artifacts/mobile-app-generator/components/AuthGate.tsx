import { Feather } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AuthScreen } from "@/components/AuthScreen";
import { useColors } from "@/hooks/useColors";
import { useSession } from "@/lib/session";

/**
 * Nothing behind this gate renders until the server has confirmed a valid session.
 *
 *   loading    checking the saved session
 *   error      could not reach the server, offer a retry (the saved session is kept)
 *   signedOut  the sign-in screen
 *   signedIn   the app
 *
 * This only decides what to draw. Every protected API call is checked again by the server.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, error, retry } = useSession();

  if (status === "signedIn") {
    return <>{children}</>;
  }
  if (status === "signedOut") {
    return <AuthScreen />;
  }
  if (status === "error") {
    return <ConnectionProblem message={error} onRetry={retry} />;
  }
  return <LoadingScreen />;
}

function LoadingScreen() {
  const colors = useColors();

  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      <View style={[styles.brandMark, { backgroundColor: colors.accent }]}>
        <Feather name="zap" size={22} color={colors.primary} />
      </View>
      <ActivityIndicator color={colors.primary} style={styles.spinner} />
      <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: colors.mutedForeground }]}>
        Checking your session
      </Text>
    </View>
  );
}

function ConnectionProblem({ message, onRetry }: { message: string | null; onRetry: () => Promise<void> }) {
  const colors = useColors();

  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      <View style={[styles.brandMark, { backgroundColor: colors.accent }]}>
        <Feather name="wifi-off" size={22} color={colors.destructive} />
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Can't reach Synkrave</Text>
      <Text style={[styles.message, { color: colors.mutedForeground }]}>
        {message ?? "Check your connection and try again."} You are still signed in.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try again"
        onPress={() => {
          void onRetry();
        }}
        style={({ pressed }) => [
          styles.retryButton,
          { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Feather name="refresh-cw" size={16} color={colors.primaryForeground} />
        <Text style={[styles.retryText, { color: colors.primaryForeground }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  brandMark: {
    alignItems: "center",
    borderRadius: 14,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  spinner: {
    marginTop: 20,
  },
  caption: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    marginTop: 12,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    marginTop: 20,
    textAlign: "center",
  },
  message: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    maxWidth: 360,
    textAlign: "center",
  },
  retryButton: {
    alignItems: "center",
    borderRadius: 12,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 24,
    minHeight: 48,
    paddingHorizontal: 22,
  },
  retryText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
});
