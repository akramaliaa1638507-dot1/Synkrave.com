import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/Toast";
import { api, setAuthToken, type AuthUser, type LoginInput, type RegisterInput } from "./api";
import {
  createSessionController,
  createSessionVault,
  type SessionController,
  type SessionState,
} from "./sessionController";

/**
 * React access to the session state machine defined in lib/sessionController.ts.
 *
 *   <AuthProvider> wraps the app once, near the root (see app/_layout.tsx).
 *   useSession()        anywhere below it for state + actions.
 *   useSignedInUser()   inside AuthGate's children, where a user is guaranteed to exist.
 */

export interface SessionContextValue {
  state: SessionState;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const controllerRef = useRef<SessionController | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createSessionController({
      api,
      vault: createSessionVault(AsyncStorage),
      notifier: {
        success: (title, message) => toastRef.current.success(title, message),
        info: (title, message) => toastRef.current.info(title, message),
        warning: (title, message) => toastRef.current.warning(title, message),
        error: (title, message) => toastRef.current.error(title, message),
      },
    });
  }
  const controller = controllerRef.current;

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  useEffect(() => {
    setAuthToken(controller.getToken());
    const unsubscribe = controller.subscribe(() => setAuthToken(controller.getToken()));
    void controller.bootstrap();
    return unsubscribe;
  }, [controller]);

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      login: (input) => controller.login(input),
      register: (input) => controller.register(input),
      loginWithGoogle: (idToken) => controller.loginWithGoogle(idToken),
      logout: () => controller.logout(),
      logoutAll: () => controller.logoutAll(),
      refreshUser: () => controller.refreshUser(),
    }),
    [state, controller],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (context === null) {
    throw new Error("useSession must be used within <AuthProvider>");
  }
  return context;
}

/** Only call where a signed-in user is guaranteed — i.e. inside AuthGate's children. */
export function useSignedInUser(): AuthUser {
  const { state } = useSession();
  if (state.user === null) {
    throw new Error("useSignedInUser was called before a user was signed in.");
  }
  return state.user;
}
