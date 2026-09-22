import React, { useState, useEffect } from "react";
import { StyleSheet, Text, View, TextInput, Pressable, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Google from "expo-auth-session/providers/google";
import { useColors } from "@/hooks/useColors";
import { useSession } from "@/lib/session";

export interface AuthScreenProps {
  onAuthSuccess?: (token: string, user: any) => void;
}

export function AuthScreen({ onAuthSuccess }: AuthScreenProps) {
  const colors = useColors();
  const { login, register, loginWithGoogle } = useSession();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    clientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
  });

  useEffect(() => {
    if (googleResponse?.type === "success" && googleResponse.params.id_token) {
      setLoading(true);
      loginWithGoogle(googleResponse.params.id_token)
        .then(() => {
          if (onAuthSuccess) onAuthSuccess("google_token", {});
        })
        .catch(() => {
          console.error("Google sign-in matrix verification failed.");
        })
        .finally(() => setLoading(false));
    }
  }, [googleResponse]);

  const handleCustomAuth = async () => {
    if (!email || !password) return;
    setLoading(true);
    try {
      if (isSignUp) {
        await register(email, password);
      } else {
        await login(email, password);
      }
    } catch (err) {
      console.error("Credentials identity routing failed:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.tabRow, { backgroundColor: colors.border }]}>
        <Pressable 
          style={[styles.tab, !isSignUp && { backgroundColor: colors.card }]} 
          onPress={() => setIsSignUp(false)}
        >
          <Text style={[styles.tabText, { color: !isSignUp ? colors.foreground : colors.mutedForeground }]}>Sign in</Text>
        </Pressable>
        <Pressable 
          style={[styles.tab, isSignUp && { backgroundColor: colors.card }]} 
          onPress={() => setIsSignUp(true)}
        >
          <Text style={[styles.tabText, { color: isSignUp ? colors.foreground : colors.mutedForeground }]}>Create account</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        onPress={() => promptGoogle()}
        disabled={loading}
        style={({ pressed }) => [styles.googleButton, { borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}
      >
        <Feather name="chrome" size={18} color={colors.foreground} />
        <Text style={[styles.googleButtonText, { color: colors.foreground }]}>Continue with Google</Text>
      </Pressable>

      <View style={styles.dividerRow}>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>OR</Text>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      </View>

      <Text style={[styles.label, { color: colors.mutedForeground }]}>Email</Text>
      <TextInput 
        style={[styles.input, { backgroundColor: colors.background, color: colors.foreground, borderColor: colors.border }]} 
        placeholder="you@company.com" 
        placeholderTextColor={colors.mutedForeground}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
      />

      <Text style={[styles.label, { color: colors.mutedForeground }]}>Password</Text>
      <TextInput 
        style={[styles.input, { backgroundColor: colors.background, color: colors.foreground, borderColor: colors.border }]} 
        placeholder="Your password" 
        placeholderTextColor={colors.mutedForeground}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <Pressable 
        style={({ pressed }) => [styles.primaryButton, { backgroundColor: colors.primary, opacity: pressed ? 0.9 : 1 }]} 
        onPress={handleCustomAuth}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>
            {isSignUp ? "Sign up" : "Sign in"}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, padding: 24, width: "100%", maxWidth: 400, borderWidth: 1 },
  tabRow: { flexDirection: "row", marginBottom: 24, borderRadius: 8, padding: 4 },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 6 },
  tabText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  label: { fontSize: 14, marginBottom: 6, marginTop: 12, fontFamily: "Inter_500Medium" },
  input: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, borderWidth: 1 },
  primaryButton: { borderRadius: 8, paddingVertical: 14, alignItems: "center", marginTop: 24 },
  primaryButtonText: { fontSize: 16, fontFamily: "Inter_700Bold" },
  googleButton: { alignItems: "center", borderRadius: 14, borderWidth: 1.5, flexDirection: "row", gap: 10, justifyContent: "center", minHeight: 52, marginBottom: 16 },
  googleButtonText: { fontFamily: "Inter_600SemiBold", fontSize: 15 },
  dividerRow: { alignItems: "center", flexDirection: "row", gap: 10, marginBottom: 16 },
  divider: { flex: 1, height: 1 }
});
