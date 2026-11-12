import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";

/**
 * Toast notifications shown at the top of the screen.
 *
 * Mount <ToastProvider> once, inside SafeAreaProvider and above anything that needs toasts.
 * Then, anywhere below it:
 *
 *   const toast = useToast();
 *   toast.success("Signed in", "Welcome back.");
 *   toast.error("Sign-in failed", "Invalid email or password.");
 *   toast.warning("Upgrade required", "Starter unlocks every template.", {
 *     action: { label: "See plans", onPress: openPlans },
 *   });
 *
 * Behavior:
 * - Up to 3 toasts are visible, the oldest is dropped first.
 * - The same toast (type, title, message) is ignored if it fires again within 1.5 seconds.
 * - Success and info close after 3.5 to 4 seconds, warnings and errors after 6 seconds.
 *   Pass `duration: 0` for a toast that stays until it is closed.
 * - Tapping the close button removes a toast. Errors are announced to screen readers immediately.
 */

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastInput {
  type?: ToastType;
  title: string;
  message?: string;
  /** Milliseconds. 0 keeps the toast until it is closed. */
  duration?: number;
  action?: ToastAction;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export interface ToastApi {
  /** Returns the toast id, or -1 when the toast was ignored as a duplicate. */
  show: (input: ToastInput) => number;
  success: (title: string, message?: string, options?: ToastOptions) => number;
  error: (title: string, message?: string, options?: ToastOptions) => number;
  info: (title: string, message?: string, options?: ToastOptions) => number;
  warning: (title: string, message?: string, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
  dismissAll: () => void;
}

interface ToastRecord {
  id: number;
  type: ToastType;
  title: string;
  message: string | undefined;
  duration: number;
  action: ToastAction | undefined;
}

const MAX_VISIBLE = 3;
const DEDUPE_WINDOW_MS = 1500;
const DEFAULT_DURATION: Record<ToastType, number> = {
  success: 3500,
  info: 4000,
  warning: 6000,
  error: 6000,
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (context === null) {
    throw new Error("useToast must be used inside <ToastProvider>");
  }
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const nextId = useRef(1);
  const recent = useRef(new Map<string, number>());

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  const show = useCallback((input: ToastInput): number => {
    const type = input.type ?? "info";
    const key = `${type}|${input.title}|${input.message ?? ""}`;
    const now = Date.now();

    const last = recent.current.get(key);
    if (last !== undefined && now - last < DEDUPE_WINDOW_MS) {
      return -1;
    }
    recent.current.set(key, now);
    if (recent.current.size > 50) {
      for (const [entryKey, time] of recent.current) {
        if (now - time > DEDUPE_WINDOW_MS) {
          recent.current.delete(entryKey);
        }
      }
    }

    const id = nextId.current;
    nextId.current += 1;

    const record: ToastRecord = {
      id,
      type,
      title: input.title,
      message: input.message,
      duration: input.duration ?? DEFAULT_DURATION[type],
      action: input.action,
    };
    setToasts((current) => [...current, record].slice(-MAX_VISIBLE));

    if (Platform.OS !== "web" && (type === "success" || type === "error")) {
      void Haptics.notificationAsync(
        type === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
      ).catch(() => undefined);
    }

    return id;
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (title, message, options) => show({ ...options, type: "success", title, message }),
      error: (title, message, options) => show({ ...options, type: "error", title, message }),
      info: (title, message, options) => show({ ...options, type: "info", title, message }),
      warning: (title, message, options) => show({ ...options, type: "warning", title, message }),
      dismiss,
      dismissAll,
    }),
    [show, dismiss, dismissAll],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} onClose={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ toasts, onClose }: { toasts: ToastRecord[]; onClose: (id: number) => void }) {
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={[styles.viewport, { top: insets.top + 8 }]}>
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onClose={onClose} />
      ))}
    </View>
  );
}

const TYPE_ICON: Record<ToastType, keyof typeof Feather.glyphMap> = {
  success: "check-circle",
  error: "alert-circle",
  warning: "alert-triangle",
  info: "info",
};

function ToastItem({ toast, onClose }: { toast: ToastRecord; onClose: (id: number) => void }) {
  const colors = useColors();
  const opacity = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(-14)).current;
  const closing = useRef(false);

  const accent: Record<ToastType, string> = {
    success: "#4ADE80",
    error: colors.destructive,
    warning: "#FBBF24",
    info: colors.primary,
  };
  const tone = accent[toast.type];

  const close = useCallback(() => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(offset, { toValue: -14, duration: 160, useNativeDriver: Platform.OS !== "web" }),
    ]).start(() => onClose(toast.id));
  }, [offset, onClose, opacity, toast.id]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(offset, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== "web" }),
    ]).start();
  }, [offset, opacity]);

  useEffect(() => {
    if (toast.duration <= 0) {
      return undefined;
    }
    const timer = setTimeout(close, toast.duration);
    return () => clearTimeout(timer);
  }, [close, toast.duration]);

  const { action } = toast;

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion={toast.type === "error" ? "assertive" : "polite"}
      style={[
        styles.toast,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          opacity,
          transform: [{ translateY: offset }],
        },
      ]}
    >
      <View style={[styles.accentBar, { backgroundColor: tone }]} />
      <Feather name={TYPE_ICON[toast.type]} size={20} color={tone} style={styles.icon} />
      <View style={styles.textColumn}>
        <Text style={[styles.title, { color: colors.foreground }]}>{toast.title}</Text>
        {toast.message ? (
          <Text style={[styles.message, { color: colors.mutedForeground }]}>{toast.message}</Text>
        ) : null}
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            hitSlop={8}
            onPress={() => {
              action.onPress();
              close();
            }}
            style={({ pressed }) => [styles.actionButton, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.actionText, { color: tone }]}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss notification"
        hitSlop={10}
        onPress={close}
        style={({ pressed }) => [styles.closeButton, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Feather name="x" size={16} color={colors.mutedForeground} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    alignItems: "center",
    elevation: 50,
    gap: 8,
    left: 0,
    paddingHorizontal: 12,
    position: "absolute",
    right: 0,
    zIndex: 9999,
  },
  toast: {
    alignItems: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    maxWidth: 520,
    overflow: "hidden",
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 12,
    width: "100%",
  },
  accentBar: {
    bottom: 0,
    left: 0,
    position: "absolute",
    top: 0,
    width: 4,
  },
  icon: {
    marginRight: 10,
    marginTop: 1,
  },
  textColumn: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    lineHeight: 20,
  },
  message: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  actionButton: {
    alignSelf: "flex-start",
    marginTop: 6,
  },
  actionText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  closeButton: {
    marginLeft: 8,
    padding: 4,
  },
});
