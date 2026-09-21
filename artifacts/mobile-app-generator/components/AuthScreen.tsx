import { Feather } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useToast } from "@/components/ui/Toast";
import { BRAND, supportMailto } from "@/constants/brand";
import { useColors } from "@/hooks/useColors";
import { isApiError, userFacingMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

/**
 * Sign-in and account creation.
 *
 * The checks here only save a round trip. The server enforces the real rules, and any message
 * it sends back is shown next to the field it belongs to, plus as a toast.
 * Server rules this screen mirrors: valid email up to 320 characters, password 1 to 128 characters
 * (at least 10 when creating an account), display name up to 100 characters.
 */

type Mode = "login" | "register";

interface FieldErrors {
  email?: string;
  password?: string;
  displayName?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_MIN_LENGTH = 10;
const PASSWORD_MAX_LENGTH = 128;
const DEFAULT_LOCK_SECONDS = 15 * 60;

function validate(mode: Mode, values: { email: string; password: string; displayName: string }): FieldErrors {
  const errors: FieldErrors = {};
  const email = values.email.trim();

  if (email.length === 0) {
    errors.email = "Enter your email address.";
  } else if (email.length > 320 || !EMAIL_PATTERN.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (values.password.length === 0) {
    errors.password = "Enter your password.";
  } else if (values.password.length > PASSWORD_MAX_LENGTH) {
    errors.password = `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  } else if (mode === "register" && values.password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (mode === "register" && values.displayName.trim().length > 100) {
    errors.displayName = "Keep your name under 100 characters.";
  }

  return errors;
}

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function AuthScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { login, register } = useSession();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const nameRef = useRef<TextInput>(null);

  useEffect(() => {
    if (lockedUntil === null) {
      return undefined;
    }
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= lockedUntil) {
        setLockedUntil(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  const lockSecondsLeft = lockedUntil === null ? 0 : Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = lockSecondsLeft > 0;
  const isRegister = mode === "register";

  const switchMode = (next: Mode) => {
    if (next === mode || submitting) {
      return;
    }
    setMode(next);
    setErrors({});
    setPassword("");
    setShowPassword(false);
  };

  const clearError = (field: keyof FieldErrors) => {
    setErrors((current) => (current[field] === undefined ? current : { ...current, [field]: undefined }));
  };

  const showServerError = (error: unknown) => {
    const fallbackTitle = isRegister ? "Couldn't create your account" : "Sign-in failed";

    if (!isApiError(error)) {
      toast.error(fallbackTitle, "Something went wrong. Please try again.");
      return;
    }

    switch (error.code) {
      case "email_taken":
        setErrors({ email: error.message });
        toast.error("Email already in use", "Sign in instead, or use a different email address.");
        return;
      case "weak_password":
        setErrors({ password: error.message });
        toast.error("Choose a stronger password", error.message);
        return;
      case "invalid_credentials":
        setErrors({ password: "Email or password is incorrect." });
        toast.error("Sign-in failed", error.message);
        return;
      case "account_locked": {
        setLockedUntil(Date.now() + (error.retryAfterSeconds ?? DEFAULT_LOCK_SECONDS) * 1000);
        setNow(Date.now());
        toast.error("Account temporarily locked", userFacingMessage(error));
        return;
      }
      case "invalid_request": {
        const next: FieldErrors = {};
        for (const detail of error.details) {
          if (detail.path === "email" || detail.path === "password" || detail.path === "displayName") {
            next[detail.path] = detail.message;
          }
        }
        setErrors(next);
        toast.error("Check your details", "Some fields need attention.");
        return;
      }
      default:
        toast.error(fallbackTitle, userFacingMessage(error));
    }
  };

  const submit = async () => {
    if (submitting || locked) {
      return;
    }

    const found = validate(mode, { email, password, displayName });
    setErrors(found);
    if (found.email !== undefined) {
      emailRef.current?.focus();
      return;
    }
    if (found.displayName !== undefined) {
      nameRef.current?.focus();
      return;
    }
    if (found.password !== undefined) {
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        const trimmedName = displayName.trim();
        await register({
          email,
          password,
          ...(trimmedName ? { displayName: trimmedName } : {}),
        });
      } else {
        await login({ email, password });
      }
    } catch (error) {
      showServerError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const openPasswordHelp = () => {
    void Linking.openURL(supportMailto("Password help")).catch(() => {
      toast.info("Email us", `Write to ${BRAND.supportEmail} and we will help you get back in.`);
    });
  };

  const buttonLabel = locked
    ? `Try again in ${formatCountdown(lockSecondsLeft)}`
    : isRegister
      ? "Create account"
      : "Sign in";

  const inputStyle = (hasError: boolean) => [
    styles.input,
    {
      backgroundColor: colors.background,
      borderColor: hasError ? colors.destructive : colors.border,
      color: colors.foreground,
    },
  ];

  return (
    <KeyboardAwareScrollViewCompat
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, 20) + 16, paddingTop: insets.top + 32 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.column}>
        <View style={styles.brandRow}>
          <View style={[styles.brandMark, { backgroundColor: colors.accent }]}>
            <Feather name="zap" size={20} color={colors.primary} />
          </View>
          <Text style={[styles.brandName, { color: colors.foreground }]}>{BRAND.name}</Text>
        </View>

        <Text style={[styles.eyebrow, { color: colors.primary }]}>PROMPT TO BLUEPRINT</Text>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>
          {isRegister ? "Create your account" : "Sign in to your workspace"}
        </Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          {isRegister
            ? "Your free plan includes one Simple Grocery Store blueprint."
            : "Turn a description into a database blueprint you can export."}
        </Text>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.segment, { backgroundColor: colors.background, borderColor: colors.border }]}>
            {(["login", "register"] as const).map((option) => {
              const active = option === mode;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active, disabled: submitting }}
                  onPress={() => switchMode(option)}
                  style={[styles.segmentButton, active && { backgroundColor: colors.accent }]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? colors.foreground : colors.mutedForeground },
                    ]}
                  >
                    {option === "login" ? "Sign in" : "Create account"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {isRegister ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Name (optional)</Text>
              <View style={styles.inputWrap}>
                <Feather name="user" size={18} color={colors.mutedForeground} style={styles.inputIcon} />
                <TextInput
                  ref={nameRef}
                  accessibilityLabel="Name"
                  autoCapitalize="words"
                  autoComplete="name"
                  editable={!submitting}
                  maxLength={100}
                  onChangeText={(value) => {
                    setDisplayName(value);
                    clearError("displayName");
                  }}
                  onSubmitEditing={() => emailRef.current?.focus()}
                  placeholder="Alex Morgan"
                  placeholderTextColor={colors.mutedForeground}
                  returnKeyType="next"
                  style={inputStyle(errors.displayName !== undefined)}
                  textContentType="name"
                  value={displayName}
                />
              </View>
              {errors.displayName ? <FieldError message={errors.displayName} color={colors.destructive} /> : null}
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Email</Text>
            <View style={styles.inputWrap}>
              <Feather name="mail" size={18} color={colors.mutedForeground} style={styles.inputIcon} />
              <TextInput
                ref={emailRef}
                accessibilityLabel="Email address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                editable={!submitting}
                keyboardType="email-address"
                maxLength={320}
                onChangeText={(value) => {
                  setEmail(value);
                  clearError("email");
                }}
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="you@company.com"
                placeholderTextColor={colors.mutedForeground}
                returnKeyType="next"
                style={inputStyle(errors.email !== undefined)}
                textContentType="emailAddress"
                value={email}
              />
            </View>
            {errors.email ? <FieldError message={errors.email} color={colors.destructive} /> : null}
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Password</Text>
            <View style={styles.inputWrap}>
              <Feather name="lock" size={18} color={colors.mutedForeground} style={styles.inputIcon} />
              <TextInput
                ref={passwordRef}
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoComplete={isRegister ? "new-password" : "current-password"}
                autoCorrect={false}
                editable={!submitting}
                maxLength={PASSWORD_MAX_LENGTH}
                onChangeText={(value) => {
                  setPassword(value);
                  clearError("password");
                }}
                onSubmitEditing={() => {
                  void submit();
                }}
                placeholder={isRegister ? `At least ${PASSWORD_MIN_LENGTH} characters` : "Your password"}
                placeholderTextColor={colors.mutedForeground}
                returnKeyType="go"
                secureTextEntry={!showPassword}
                style={[inputStyle(errors.password !== undefined), styles.passwordInput]}
                textContentType={isRegister ? "newPassword" : "password"}
                value={password}
              />
              <Pressable
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => setShowPassword((current) => !current)}
                style={styles.eyeButton}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={18} color={colors.mutedForeground} />
              </Pressable>
            </View>
            {errors.password ? (
              <FieldError message={errors.password} color={colors.destructive} />
            ) : isRegister ? (
              <Text style={[styles.hint, { color: colors.mutedForeground }]}>
                Use a passphrase you don't use anywhere else. Avoid your name and email.
              </Text>
            ) : null}
          </View>

          <Pressable
            accessibilityLabel={buttonLabel}
            accessibilityRole="button"
            accessibilityState={{ busy: submitting, disabled: submitting || locked }}
            disabled={submitting || locked}
            onPress={() => {
              void submit();
            }}
            style={({ pressed }) => [
              styles.primaryButton,
              {
                backgroundColor: colors.primary,
                opacity: submitting || locked ? 0.6 : pressed ? 0.88 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>{buttonLabel}</Text>
            )}
          </Pressable>

          {!isRegister ? (
            <Pressable accessibilityRole="link" onPress={openPasswordHelp} style={styles.helpLink}>
              <Text style={[styles.helpText, { color: colors.mutedForeground }]}>
                Forgot your password? <Text style={{ color: colors.primary }}>Email support</Text>
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Feather name="shield" size={14} color={colors.mutedForeground} />
          <Text style={[styles.footerText, { color: colors.mutedForeground }]}>
            Passwords are hashed on our server and never stored in readable form.
          </Text>
        </View>
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

function FieldError({ message, color }: { message: string; color: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.errorRow}>
      <Feather name="alert-circle" size={14} color={color} />
      <Text style={[styles.errorText, { color }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    alignItems: "center",
    flexGrow: 1,
    paddingHorizontal: 20,
  },
  column: {
    maxWidth: 440,
    width: "100%",
  },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginBottom: 36,
  },
  brandMark: {
    alignItems: "center",
    borderRadius: 11,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  brandName: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 2.4,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 30,
    lineHeight: 36,
    marginTop: 10,
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    gap: 16,
    marginTop: 28,
    padding: 18,
  },
  segment: {
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    padding: 4,
  },
  segmentButton: {
    alignItems: "center",
    borderRadius: 9,
    flex: 1,
    justifyContent: "center",
    minHeight: 40,
  },
  segmentText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  field: {
    gap: 6,
  },
  label: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  inputWrap: {
    justifyContent: "center",
  },
  inputIcon: {
    left: 14,
    position: "absolute",
    zIndex: 1,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    minHeight: 52,
    paddingLeft: 44,
    paddingRight: 14,
  },
  passwordInput: {
    paddingRight: 46,
  },
  eyeButton: {
    padding: 4,
    position: "absolute",
    right: 12,
    zIndex: 1,
  },
  hint: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
  },
  errorRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  errorText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 17,
  },
  primaryButton: {
    alignItems: "center",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 4,
    minHeight: 52,
  },
  primaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  helpLink: {
    alignItems: "center",
    paddingVertical: 4,
  },
  helpText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  footer: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 20,
    paddingHorizontal: 8,
  },
  footerText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
});
