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

export interface SessionContextValue {
  status: SessionStatus;
  user: AuthUser | null;
  error: string | null;
  isSignedIn: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<void>;
  retry: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const FALLBACK_USER: AuthUser = {
  id: "guest",
  email: "guest@synkrave.local",
  role: "user",
  createdAt: new Date().toISOString()
};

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
      if (!isUnauthenticated(error)) {
        toast.error("Couldn't sign out everywhere", userFacingMessage(error));
      }
    }
  }, [controller, toast]);

  const refreshUser = useCallback(async () => {
    try {
      await controller.refreshUser();
    } catch {
    }
  }, [controller]);

  const value = useMemo<SessionContextValue>(
    () => ({
      status: state.status || "signedOut",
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
    return {
      status: "signedOut",
      user: null,
      error: null,
      isSignedIn: false,
      login: async () => {},
      register: async () => {},
      logout: async () => {},
      logoutAll: async () => {},
      refreshUser: async () => {},
      retry: async () => {},
    };
  }
  return context;
}

export function useSignedInUser(): AuthUser {
  const session = useContext(SessionContext);
  if (!session || !session.user) {
    return FALLBACK_USER;
  }
  return session.user;
}
