import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useToast } from "@/components/ui/Toast";
import {
  api,
  configureApi,
  isUnauthenticated,
  userFacingMessage,
  type AuthUser,
  type LoginInput,
  type RegisterInput,
} from "@/lib/api";
import {
  createSessionController,
  createSessionVault,
  type SessionController,
  type SessionStatus,
} from "@/lib/sessionController";

/**
 * React access to the signed-in session.
 *
 * Mount order in app/_layout.tsx: <ToastProvider> outside, <AuthProvider> inside it.
 *
 *   const { status, user, login, register, logout } = useSession();
 *
 * The state machine lives in lib/sessionController.ts. This file only connects it to
 * AsyncStorage, the API client and the toast system.
 */

export interface SessionContextValue {
  status: SessionStatus;
  user: AuthUser | null;
  /** Set when status is "error". Safe to show to a person. */
  error: string | null;
  isSignedIn: boolean;
  /** Throws an ApiError on failure so the form can show it. */
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  /** Signs out every device. Shows its own error toast on failure. */
  logoutAll: () => Promise<void>;
  /** Re-reads the profile and plan, for example after a purchase. Never throws. */
  refreshUser: () => Promise<void>;
  /** Checks the saved session again after a connection problem. */
  retry: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const controllerRef = useRef<SessionController | null>(null);

  if (controllerRef.current === null) {
    controllerRef.current = createSessionController({
      api,
      vault: createSessionVault(AsyncStorage),
      notifier: {
        success: (title, message) => toast.success(title, message),
        info: (title, message) => toast.info(title, message),
        warning: (title, message) => toast.warning(title, message),
        error: (title, message) => toast.error(title, message),
      },
    });
  }
  const controller = controllerRef.current;

  // Registered before the first check runs, so the API client always has its token source.
  useEffect(() => {
    configureApi({
      getToken: () => controller.getToken(),
      onUnauthorized: () => controller.handleUnauthorized(),
    });
    void controller.bootstrap();
  }, [controller]);

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  const login = useCallback((input: LoginInput) => controller.login(input), [controller]);
  const register = useCallback((input: RegisterInput) => controller.register(input), [controller]);
  const logout = useCallback(() => controller.logout(), [controller]);
  const retry = useCallback(() => controller.bootstrap(), [controller]);

  const logoutAll = useCallback(async () => {
    try {
      await controller.logoutAll();
    } catch (error) {
      // An expired session already signed the person out and said so.
      if (!isUnauthenticated(error)) {
        toast.error("Couldn't sign out everywhere", userFacingMessage(error));
      }
    }
  }, [controller, toast]);

  const refreshUser = useCallback(async () => {
    try {
      await controller.refreshUser();
    } catch {
      // Keep showing the last known profile. An expired session is handled by the API client.
    }
  }, [controller]);

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      error: state.error,
      isSignedIn: state.status === "signedIn",
      login,
      register,
      logout,
      logoutAll,
      refreshUser,
      retry,
    }),
    [state, login, register, logout, logoutAll, refreshUser, retry],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (context === null) {
    throw new Error("useSession must be used inside <AuthProvider>");
  }
  return context;
}

/**
 * For components that only render while signed in (everything behind <AuthGate>).
 * Throws if used outside the signed-in app, which would be a bug.
 */
export function useSignedInUser(): AuthUser {
  const { user } = useSession();
  if (user === null) {
    throw new Error("useSignedInUser must be used inside the signed-in app");
  }
  return user;
}
