import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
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
import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { Feather } from "@expo/vector-icons";
import { GoogleIcon } from "@/components/icons/GoogleIcon";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { BRAND } from "@/constants/brand";
import { useSession } from '@/lib/session';
import { passkeysSupported } from '@/lib/passkey';
import { useToast } from '@/components/ui/Toast';
import { api, userFacingMessage } from '@/lib/api';
import { CANONICAL_WEB_ORIGIN, isCanonicalWebHost } from '@/lib/webOrigin';


// Official brand mark (cropped to content, 189x170). 44dp tall here, 49dp wide keeps the ratio.
const LOGO_MARK = require("../assets/images/logo-mark.png");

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

// Web only: lets the Google sign-in window hand its result back to the app and close itself.
// Without this call the redirect back from Google never completes.
WebBrowser.maybeCompleteAuthSession();

const SUPPORT_EMAIL = 'hello@synkrave.com';

// On the live site the redirect URI is the exact string registered in Google Cloud Console
// (https://www.synkrave.com). Anywhere else (localhost, native) fall back to Expo's default.
const GOOGLE_REDIRECT_URI = isCanonicalWebHost() ? CANONICAL_WEB_ORIGIN : makeRedirectUri({ path: "" });

const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim() || "";

type FieldName = 'email' | 'password' | 'code' | 'newPassword' | 'confirmPassword' | null;
type Mode = 'auth' | 'forgotEmail' | 'forgotReset';

const OTP_LENGTH = 6;
const OTP_TTL_MINUTES = 10;
const RESEND_SECONDS = 60;
// Mirrors PASSWORD_MIN_LENGTH on the server. The server stays the source of truth.
const MIN_PASSWORD_LENGTH = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen() {
  const { login, register, loginWithGoogle, loginWithPasskey } = useSession();
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<FieldName>(null);
  // True from the moment Google hands back its result until the server has answered. Without it the
  // sign-in form sat there untouched for that second, which looked like the sign-in had failed.
  const [googleBusy, setGoogleBusy] = useState(false);
  // Set when Google's own button can't load (ad blocker, blocked domain). The old button then takes over.
  const [gisUnavailable, setGisUnavailable] = useState(false);

  // Password reset
  const [mode, setMode] = useState<Mode>('auth');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const newPasswordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const [, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    clientId: GOOGLE_CLIENT_ID || "placeholder.apps.googleusercontent.com",
    redirectUri: GOOGLE_REDIRECT_URI,
  });

  // One place that turns a Google ID token into a signed-in session, used by Google's own web
  // button and by the older popup/native flow below.
  const signInWithGoogleToken = (idToken: string) => {
    setGoogleBusy(true);
    loginWithGoogle(idToken).catch((err) => {
      if (mountedRef.current) setGoogleBusy(false);
      toast.error("Google sign-in failed", userFacingMessage(err));
    });
  };

  // Web with a Google client ID: use Google's own button (no second window, no redirect).
  const showGoogleButton = Platform.OS === 'web' && GOOGLE_CLIENT_ID !== "" && !gisUnavailable;

  useEffect(() => {
    if (googleResponse?.type === "success" && googleResponse.params?.id_token) {
      signInWithGoogleToken(googleResponse.params.id_token);
    } else if (googleResponse?.type === "error") {
      toast.error("Google sign-in failed", googleResponse.error?.message ?? "Google returned an error.");
    }
  }, [googleResponse]);

  const handleGooglePress = () => {
    if (GOOGLE_CLIENT_ID === "") {
      toast.error("Google sign-in isn't set up", "This build has no EXPO_PUBLIC_GOOGLE_CLIENT_ID. Add it in Vercel and redeploy.");
      return;
    }
    promptGoogle?.();
  };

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

  const clearResetFields = () => {
    setCode('');
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setResendIn(0);
  };

  const openForgotPassword = () => {
    clearResetFields();
    setMode('forgotEmail');
  };

  const backToSignIn = () => {
    clearResetFields();
    setMode('auth');
    setIsRegistering(false);
  };

  const sendCode = async (isResend = false) => {
    if (submitting) return;
    const target = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(target)) {
      toast.error("Enter a valid email", "Use the email address you signed up with.");
      return;
    }
    setSubmitting(true);
    try {
      await api.requestPasswordReset(target);
      if (!mountedRef.current) return;
      setEmail(target);
      setCode('');
      setResendIn(RESEND_SECONDS);
      setMode('forgotReset');
      toast.info(
        isResend ? "Code sent again" : "Check your email",
        `If an account exists for ${target}, a ${OTP_LENGTH}-digit code is on its way.`,
      );
    } catch (err) {
      toast.error("Couldn't send the code", userFacingMessage(err));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const handleReset = async () => {
    if (submitting) return;
    if (code.length !== OTP_LENGTH) {
      toast.error("Enter the code", `Type the ${OTP_LENGTH}-digit code from your email.`);
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      toast.error("Password too short", `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords don't match", "Type the same new password in both fields.");
      return;
    }
    setSubmitting(true);
    try {
      await api.resetPassword({ email: email.trim().toLowerCase(), code, newPassword });
      if (!mountedRef.current) return;
      toast.success("Password updated", "Sign in with your new password.");
      setPassword('');
      backToSignIn();
    } catch (err) {
      toast.error("Couldn't reset your password", userFacingMessage(err));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const openSupport = () => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Password%20help`).catch(() => {
      toast.error("Couldn't open email", `Write to ${SUPPORT_EMAIL} for help.`);
    });
  };

  const openLegal = (url: string) => {
    Linking.openURL(url).catch(() => {
      toast.error("Couldn't open the page", `Visit ${url} in your browser.`);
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
            <Image source={LOGO_MARK} style={styles.brandLogo} resizeMode="contain" accessible={false} />
            <Text style={styles.brandName}>Synkrave</Text>
          </View>

          {/* Heading */}
          <Text style={styles.eyebrow}>
            {mode === 'auth' ? 'PROMPT TO BLUEPRINT' : mode === 'forgotEmail' ? 'ACCOUNT RECOVERY' : 'VERIFY AND RESET'}
          </Text>
          <Text style={styles.title}>
            {mode === 'auth'
              ? isRegistering
                ? 'Create your workspace'
                : 'Sign in to your workspace'
              : mode === 'forgotEmail'
                ? 'Reset your password'
                : 'Check your email'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'auth'
              ? 'Turn a description into a database blueprint you can export.'
              : mode === 'forgotEmail'
                ? `Enter the email for your account and we'll send you a ${OTP_LENGTH}-digit code.`
                : `We sent a ${OTP_LENGTH}-digit code to ${email.trim().toLowerCase()}. It expires in ${OTP_TTL_MINUTES} minutes.`}
          </Text>

          {/* Sign in / Create account */}
          {mode === 'auth' && (
            <View style={styles.card}>
              <View style={styles.googleSlot}>
                {(() => {
                  const googleFace = (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Continue with Google"
                      onPress={handleGooglePress}
                      style={({ pressed }) => [styles.googleButton, { opacity: pressed ? 0.85 : 1 }]}
                    >
                      <View style={styles.googleIconBadge}>
                        <GoogleIcon size={14} />
                      </View>
                      <Text style={styles.googleButtonText}>Continue with Google</Text>
                    </Pressable>
                  );
                  return showGoogleButton ? (
                    <GoogleSignInButton
                      clientId={GOOGLE_CLIENT_ID}
                      onCredential={signInWithGoogleToken}
                      onUnavailable={() => setGisUnavailable(true)}
                    >
                      {googleFace}
                    </GoogleSignInButton>
                  ) : (
                    googleFace
                  );
                })()}
              </View>

              {passkeysSupported() && !isRegistering ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={passkeyBusy}
                  onPress={() => {
                    setPasskeyBusy(true);
                    loginWithPasskey()
                      .catch((err) => toast.error("Passkey sign-in failed", userFacingMessage(err)))
                      .finally(() => {
                        if (mountedRef.current) setPasskeyBusy(false);
                      });
                  }}
                  style={{ minHeight: 48, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 12, borderColor: colors.border, opacity: passkeyBusy ? 0.5 : 1 }}
                >
                  <Feather name="key" size={16} color={colors.foreground} />
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>{passkeyBusy ? "Waiting..." : "Sign in with Passkey"}</Text>
                </Pressable>
              ) : null}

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
                  style={styles.eyeButton}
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
                  <Text style={styles.supportLink} onPress={openForgotPassword} accessibilityRole="link">
                    Reset it
                  </Text>
                </Text>
              )}
            </View>
          )}

          {/* Step 1: ask for the account email */}
          {mode === 'forgotEmail' && (
            <View style={styles.card}>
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
                  returnKeyType="send"
                  onSubmitEditing={() => sendCode(false)}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send reset code"
                onPress={() => sendCode(false)}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.submitButton,
                  { opacity: submitting ? 0.7 : pressed ? 0.9 : 1 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.accentText} />
                ) : (
                  <Text style={styles.submitText}>Send code</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to sign in"
                onPress={backToSignIn}
                hitSlop={8}
                style={styles.linkRow}
              >
                <Feather name="arrow-left" size={16} color={colors.accent} />
                <Text style={styles.supportLink}>Back to sign in</Text>
              </Pressable>
            </View>
          )}

          {/* Step 2: enter the emailed code and choose a new password */}
          {mode === 'forgotReset' && (
            <View style={styles.card}>
              <Text style={styles.label}>Verification code</Text>
              <View style={[styles.inputWrap, focusedField === 'code' && styles.inputWrapFocused]}>
                <Feather name="hash" size={20} color={colors.mutedForeground} />
                <TextInput
                  style={[styles.input, styles.codeInput]}
                  placeholder="000000"
                  placeholderTextColor={colors.mutedForeground}
                  value={code}
                  onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, OTP_LENGTH))}
                  keyboardType="number-pad"
                  maxLength={OTP_LENGTH}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="oneTimeCode"
                  autoComplete="one-time-code"
                  returnKeyType="next"
                  onSubmitEditing={() => newPasswordRef.current?.focus()}
                  onFocus={() => setFocusedField('code')}
                  onBlur={() => setFocusedField(null)}
                  accessibilityLabel="Verification code"
                />
              </View>

              <Text style={styles.label}>New password</Text>
              <View style={[styles.inputWrap, focusedField === 'newPassword' && styles.inputWrapFocused]}>
                <Feather name="lock" size={20} color={colors.mutedForeground} />
                <TextInput
                  ref={newPasswordRef}
                  style={styles.input}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  placeholderTextColor={colors.mutedForeground}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  autoComplete="password-new"
                  returnKeyType="next"
                  onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                  onFocus={() => setFocusedField('newPassword')}
                  onBlur={() => setFocusedField(null)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showNewPassword ? "Hide password" : "Show password"}
                  onPress={() => setShowNewPassword((v) => !v)}
                  hitSlop={12}
                  style={styles.eyeButton}
                >
                  <Feather name={showNewPassword ? "eye-off" : "eye"} size={20} color={colors.subtle} />
                </Pressable>
              </View>

              <Text style={styles.label}>Confirm new password</Text>
              <View style={[styles.inputWrap, focusedField === 'confirmPassword' && styles.inputWrapFocused]}>
                <Feather name="lock" size={20} color={colors.mutedForeground} />
                <TextInput
                  ref={confirmPasswordRef}
                  style={styles.input}
                  placeholder="Repeat the new password"
                  placeholderTextColor={colors.mutedForeground}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  autoComplete="password-new"
                  returnKeyType="go"
                  onSubmitEditing={handleReset}
                  onFocus={() => setFocusedField('confirmPassword')}
                  onBlur={() => setFocusedField(null)}
                />
                {/* Was missing here — the row had 2 children (icon + input) vs. 3 on the New
                    password row above (icon + input + eye button). Since `input` is flex: 1,
                    that made this row's text stretch further right than the row above it,
                    a visible misalignment. Shares showNewPassword's state on purpose: one
                    toggle reveals both new-password fields together, same as before. */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showNewPassword ? "Hide password" : "Show password"}
                  onPress={() => setShowNewPassword((v) => !v)}
                  hitSlop={12}
                  style={styles.eyeButton}
                >
                  <Feather name={showNewPassword ? "eye-off" : "eye"} size={20} color={colors.subtle} />
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset password"
                onPress={handleReset}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.submitButton,
                  { opacity: submitting ? 0.7 : pressed ? 0.9 : 1 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.accentText} />
                ) : (
                  <Text style={styles.submitText}>Reset password</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Resend code"
                accessibilityState={{ disabled: resendIn > 0 || submitting }}
                onPress={() => sendCode(true)}
                disabled={resendIn > 0 || submitting}
                hitSlop={8}
                style={styles.linkRow}
              >
                <Text style={[styles.supportLink, (resendIn > 0 || submitting) && styles.linkDisabled]}>
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
                </Text>
              </Pressable>

              <View style={styles.linkSplit}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Use a different email"
                  onPress={() => {
                    clearResetFields();
                    setMode('forgotEmail');
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.mutedLink}>Use a different email</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back to sign in"
                  onPress={backToSignIn}
                  hitSlop={8}
                >
                  <Text style={styles.mutedLink}>Back to sign in</Text>
                </Pressable>
              </View>

              <Text style={styles.supportText}>
                No email after a few minutes?{' '}
                <Text style={styles.supportLink} onPress={openSupport} accessibilityRole="link">
                  Email support
                </Text>
              </Text>
            </View>
          )}

          <View style={styles.footerRow}>
            <Feather name="shield" size={16} color={colors.mutedForeground} style={styles.footerIcon} />
            <Text style={styles.footerText}>
              Passwords are hashed on our server and never stored in plain text.
            </Text>
          </View>

          <Text style={styles.legalText}>
            By continuing, you agree to our{' '}
            <Text style={styles.supportLink} onPress={() => openLegal(BRAND.termsUrl)} accessibilityRole="link">
              Terms of Service
            </Text>{' '}
            and{' '}
            <Text style={styles.supportLink} onPress={() => openLegal(BRAND.privacyUrl)} accessibilityRole="link">
              Privacy Policy
            </Text>
            .
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
      {googleBusy ? (
        <View style={styles.signingInOverlay} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color="#6ce6f7" />
          <Text style={styles.signingInText}>Signing you in...</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  signingInOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    backgroundColor: 'rgba(10, 14, 23, 0.94)',
    gap: 16,
    justifyContent: 'center',
  },
  signingInText: { color: '#94a3b8', fontSize: 15 },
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
  brandLogo: { width: 49, height: 44 },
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
    borderColor: colors.border,
    backgroundColor: '#1e293b',
  },
  googleSlot: { marginBottom: 16 },
  googleIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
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
  // Show/hide password button. Never shrinks, so it always sits inside the box at the right edge.
  eyeButton: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    // Lets the text box shrink below its natural width so the eye button stays inside the row.
    minWidth: 0,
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
  linkDisabled: { opacity: 0.5 },
  mutedLink: { color: colors.subtle, fontSize: 14, fontWeight: '600' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  linkSplit: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  codeInput: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
  },

  footerRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 24, paddingHorizontal: 4 },
  footerIcon: { marginTop: 2, marginRight: 10 },
  footerText: { flex: 1, color: colors.mutedForeground, fontSize: 14, lineHeight: 21 },
  legalText: { color: colors.mutedForeground, fontSize: 13, lineHeight: 20, marginTop: 16, paddingHorizontal: 4 },
});
