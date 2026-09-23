import React, { useState, useEffect } from 'react';
import { View, TextInput, Button, StyleSheet, Text, Pressable, Platform } from 'react-native';
import * as Google from "expo-auth-session/providers/google";
import { makeRedirectUri } from "expo-auth-session";
import { Feather } from "@expo/vector-icons";
import { useSession } from '@/lib/session';
import { useToast } from '@/components/ui/Toast';
import { userFacingMessage } from '@/lib/api';

const colors = {
  border: '#1e293b',
  foreground: '#ffffff',
  mutedForeground: '#64748b'
};

// Fixed, deterministic redirect target — do NOT let this default to the
// current page's path, since this app is a client-routed SPA and the
// "current path" changes depending on where the user opened the login
// screen from. Register this exact value in Google Cloud Console.
const GOOGLE_REDIRECT_URI = makeRedirectUri({ path: "" });

export function AuthScreen() {
  const { login, register, loginWithGoogle } = useSession();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const googleClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "placeholder.apps.googleusercontent.com";
  const [, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    clientId: googleClientId,
    redirectUri: GOOGLE_REDIRECT_URI,
  });

  useEffect(() => {
    if (__DEV__) {
      // One-time: copy this exact value into Google Cloud Console → Credentials →
      // your OAuth client → Authorized redirect URIs.
      console.log("Google OAuth redirect URI:", GOOGLE_REDIRECT_URI);
    }
  }, []);

  // ...rest unchanged

  useEffect(() => {
    if (googleResponse?.type === "success" && googleResponse.params?.id_token) {
      loginWithGoogle(googleResponse.params.id_token).catch((err) => {
        toast.error("Google sign-in failed", userFacingMessage(err));
      });
    }
    // loginWithGoogle intentionally omitted: it's stable across renders for our purposes
    // and re-running this effect on every identity change would double-fire the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleResponse]);

  const handleSubmit = async () => {
    if (!email || !password || submitting) return;
    setSubmitting(true);
    try {
      if (isRegistering) {
        await register({ email, password });
      } else {
        await login({ email, password });
      }
    } catch (err) {
      toast.error(isRegistering ? "Couldn't create account" : "Couldn't sign in", userFacingMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        onPress={() => promptGoogle?.()}
        style={({ pressed }) => [styles.googleButton, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Feather name="chrome" size={18} color={colors.foreground} />
        <Text style={styles.googleButtonText}>Continue with Google</Text>
      </Pressable>

      <View style={styles.dividerRow}>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>OR</Text>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      </View>

      <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" placeholderTextColor="#64748b" />
      <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry placeholderTextColor="#64748b" />
      <Button title={isRegistering ? "Sign Up" : "Sign In"} onPress={handleSubmit} disabled={submitting} color="#00ffff" />
      <Text style={styles.toggle} onPress={() => setIsRegistering(!isRegistering)}>
        {isRegistering ? "Already have an account? Sign In" : "Don't have an account? Sign Up"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0a0e17' },
  input: { backgroundColor: '#1a1f2c', color: '#fff', padding: 15, marginBottom: 15, borderRadius: 8 },
  toggle: { color: '#00ffff', textAlign: 'center', marginTop: 15 },
  googleButton: { alignItems: "center", borderRadius: 14, borderWidth: 1.5, flexDirection: "row", gap: 10, justifyContent: "center", minHeight: 52, marginBottom: 16, borderColor: colors.border, backgroundColor: '#1e293b' },
  googleButtonText: { fontFamily: Platform.OS === 'web' ? 'System, -apple-system, sans-serif' : 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  dividerRow: { alignItems: "center", flexDirection: "row", gap: 10, marginBottom: 16 },
  divider: { flex: 1, height: 1 }
});
