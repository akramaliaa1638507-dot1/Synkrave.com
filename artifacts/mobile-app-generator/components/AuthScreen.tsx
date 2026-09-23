import React, { useState, useEffect } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  Text,
  Pressable,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Linking,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import * as Google from "expo-auth-session/providers/google";
import { makeRedirectUri } from "expo-auth-session";
import { Feather } from "@expo/vector-icons";
import { useSession } from '@/lib/session';
import { useToast } from '@/components/ui/Toast';
import { userFacingMessage } from '@/lib/api';

const colors = {
  background: '#0a0e17',
  card: '#0f141e',
  cardBorder: '#1e293b',
  border: '#1e293b',
  input: '#1a1f2c',
  inputBorder: '#273246',
  tabActive: '#1e293b',
  foreground: '#ffffff',
  subtle: '#94a3b8',
  mutedForeground: '#64748b',
  accent: '#6ce6f7',
  accentText: '#04222b',
};

const SUPPORT_EMAIL = 'support@synkrave.com';

const GOOGLE_REDIRECT_URI = makeRedirectUri({ path: "" });

type FieldName = 'email' | 'password' | null;

export function AuthScreen() {
  const { login, register, loginWithGoogle } = useSession();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<FieldName>(null);

  const googleClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "placeholder.apps.googleusercontent.com";
  const [, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    clientId: googleClientId,
    redirectUri: GOOGLE_REDIRECT_URI,
  });

  useEffect(() => {
    if (googleResponse?.type === "success" && googleResponse.params?.id_token) {
      loginWithGoogle(googleResponse.params.id_token).catch((err) => {
        toast.error("Google sign-in failed", userFacingMessage(err));
      });
    }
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

  const openSupport = () => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Password%20help`).catch(() => {
      toast.error("Couldn't open email", `Write to ${SUPPORT_EMAIL} for help.`);
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Brand */}
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Feather name="zap" size={24} color={colors.accent} />
            </View>
            <Text style={styles.brandName}>Synkrave</Text>
          </View>

          {/* Heading */}
          <Text style={styles.eyebrow}>PROMPT TO BLUEPRINT</Text>
          <Text style={styles.title}>
            {isRegistering ? 'Create your workspace' : 'Sign in to your workspace'}
          </Text>
          <Text style={styles.subtitle}>
            Turn a description into a database blueprint you can export.
          </Text>

          {/* Form card */}
          <View style={styles.card}>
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
              <Text style={styles.dividerText}>OR</Text>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
            </View>

            {/* Tabs */}
            <View style={styles.tabs} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: !isRegistering }}
                onPress={() => setIsRegistering(false)}
                style={[styles.tab, !isRegistering && styles.tabActive]}
              >
                <Text style={[styles.tabText, !isRegistering && styles.tabTextActive]}>Sign in</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: isRegistering }}
                onPress={() => setIsRegistering(true)}
                style={[styles.tab, isRegistering && styles.tabActive]}
              >
                <Text style={[styles.tabText, isRegistering && styles.tabTextActive]}>Create account</Text>
              </Pressable>
            </View>

            {/* Email */}
            <Text style={styles.label}>Email</Text>
            <View style={[styles.inputWrap, focusedField === 'email' && styles.inputWrapFocused]}>
              <Feather name="mail" size={20} color={colors.mutedForeground} />
              <TextInput
                style={styles.input}
                placeholder="you@company.com"
                placeholderTextColor={colors.mutedForeground}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                returnKeyType="next"
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            {/* Password */}
            <Text style={styles.label}>Password</Text>
            <View style={[styles.inputWrap, focusedField === 'password' && styles.inputWrapFocused]}>
              <Feather name="lock" size={20} color={colors.mutedForeground} />
              <TextInput
                style={styles.input}
                placeholder="Your password"
                placeholderTextColor={colors.mutedForeground}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType={isRegistering ? 'newPassword' : 'password'}
                autoComplete={isRegistering ? 'password-new' : 'password'}
                returnKeyType="go"
                onSubmitEditing={handleSubmit}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField(null)}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={12}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={20} color={colors.subtle} />
              </Pressable>
            </View>

            {/* Submit */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isRegistering ? "Create account" : "Sign in"}
              onPress={handleSubmit}
              disabled={submitting}
              style={({ pressed }) => [
                styles.submitButton,
                { opacity: submitting ? 0.7 : pressed ? 0.9 : 1 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={colors.accentText} />
              ) : (
                <Text style={styles.submitText}>{isRegistering ? 'Create account' : 'Sign in'}</Text>
              )}
            </Pressable>

            {!isRegistering && (
              <Text style={styles.supportText}>
                Forgot your password?{' '}
                <Text style={styles.supportLink} onPress={openSupport} accessibilityRole="link">
                  Email support
                </Text>
              </Text>
            )}
          </View>

          <View style={styles.footerRow}>
            <Feather name="shield" size={16} color={colors.mutedForeground} style={styles.footerIcon} />
            <Text style={styles.footerText}>
              Passwords are hashed on our server and never stored in plain text.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },

  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 40 },
  brandIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#131c2b',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: { color: colors.foreground, fontSize: 24, fontWeight: '700', letterSpacing: 0.2 },

  eyebrow: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 3.5,
    marginBottom: 14,
  },
  title: {
    color: colors.foreground,
    fontSize: 38,
    lineHeight: 46,
    fontWeight: '800',
    marginBottom: 14,
  },
  subtitle: {
    color: colors.subtle,
    fontSize: 17,
    lineHeight: 26,
    marginBottom: 32,
  },

  card: {
    backgroundColor: colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: 20,
  },

  googleButton: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1.5,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    minHeight: 52,
    marginBottom: 16,
    borderColor: colors.border,
    backgroundColor: '#1e293b',
  },
  googleButtonText: {
    color: colors.foreground,
    fontFamily: Platform.OS === 'web' ? 'System, -apple-system, sans-serif' : 'Inter_600SemiBold',
    fontSize: 15,
    fontWeight: '600',
  },

  dividerRow: { alignItems: "center", flexDirection: "row", gap: 10, marginBottom: 16 },
  divider: { flex: 1, height: 1 },
  dividerText: { color: colors.mutedForeground, fontSize: 12, fontWeight: '600' },

  tabs: {
    flexDirection: 'row',
    padding: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    marginBottom: 24,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: { backgroundColor: colors.tabActive },
  tabText: { color: colors.subtle, fontSize: 16, fontWeight: '600' },
  tabTextActive: { color: colors.foreground },

  label: {
    color: colors.subtle,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 10,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 16,
    paddingHorizontal: 16,
    minHeight: 56,
    marginBottom: 22,
  },
  inputWrapFocused: { borderColor: colors.accent },
  input: {
    flex: 1,
    color: colors.foreground,
    fontSize: 17,
    paddingVertical: 14,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },

  submitButton: {
    backgroundColor: colors.accent,
    borderRadius: 16,
    minHeight: 56,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: { color: colors.accentText, fontSize: 18, fontWeight: '800' },

  supportText: {
    color: colors.mutedForeground,
    fontSize: 15,
    textAlign: 'center',
    marginTop: 20,
  },
  supportLink: { color: colors.accent, fontWeight: '600' },

  footerRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 24, paddingHorizontal: 4 },
  footerIcon: { marginTop: 2, marginRight: 10 },
  footerText: { flex: 1, color: colors.mutedForeground, fontSize: 14, lineHeight: 21 },
});
