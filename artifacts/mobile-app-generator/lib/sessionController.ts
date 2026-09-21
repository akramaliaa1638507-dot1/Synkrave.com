import {
  isUnauthenticated,
  userFacingMessage,
  type AuthSession,
  type AuthUser,
  type CallOptions,
  type LoginInput,
  type RegisterInput,
} from "./api";

/**
 * The sign-in state machine, with no React and no React Native imports so it can be tested alone.
 * lib/session.tsx wraps it for React.
 *
 * States:
 *   loading    the app just opened and the saved session is being checked
 *   signedOut  no valid session, show the sign-in screen
 *   signedIn   `user` is set
 *   error      the saved session could not be checked (server or network problem).
 *              The saved token is kept, so a retry can succeed without signing in again.
 *
 * What is stored on the device: the session token and its expiry, nothing else. The user profile
 * and plan are always read fresh from the server, so a tier change is never shown stale.
 *
 * Only the session token is stored, under one key. The default storage adapter is AsyncStorage,
 * which is not encrypted. If you want hardware-backed storage on phones, pass an expo-secure-store
 * adapter to createSessionVault instead. Nothing else has to change.
 */

export const SESSION_STORAGE_KEY = "synkrave.session.v1";

// Session tokens are 32 random bytes, base64url, 43 characters. Anything else is not ours.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface StoredSession {
  token: string;
  expiresAt: string;
}

export interface SessionVault {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate["token"] === "string" &&
    TOKEN_PATTERN.test(candidate["token"]) &&
    typeof candidate["expiresAt"] === "string" &&
    Number.isFinite(Date.parse(candidate["expiresAt"]))
  );
}

/** Reads and writes the saved session. Corrupt or foreign data is deleted, never trusted. */
export function createSessionVault(storage: KeyValueStorage): SessionVault {
  return {
    async load() {
      let raw: string | null;
      try {
        raw = await storage.getItem(SESSION_STORAGE_KEY);
      } catch {
        return null;
      }
      if (raw === null) {
        return null;
      }

      try {
        const parsed: unknown = JSON.parse(raw);
        if (isStoredSession(parsed)) {
          return { token: parsed.token, expiresAt: parsed.expiresAt };
        }
      } catch {
        // Fall through and delete it.
      }

      try {
        await storage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Nothing more to do.
      }
      return null;
    },

    async save(session) {
      await storage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ token: session.token, expiresAt: session.expiresAt }),
      );
    },

    async clear() {
      try {
        await storage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // If storage is unavailable there is nothing saved to clear.
      }
    },
  };
}

export type SessionStatus = "loading" | "signedOut" | "signedIn" | "error";

export interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  /** Set only when status is "error". Safe to show to a person. */
  error: string | null;
}

export const INITIAL_SESSION_STATE: SessionState = { status: "loading", user: null, error: null };

export interface SessionApi {
  login(input: LoginInput): Promise<AuthSession>;
  register(input: RegisterInput): Promise<AuthSession>;
  logout(options?: CallOptions): Promise<void>;
  logoutAll(options?: CallOptions): Promise<void>;
  me(options?: CallOptions): Promise<AuthUser>;
}

export interface SessionNotifier {
  success(title: string, message?: string): void;
  info(title: string, message?: string): void;
  warning(title: string, message?: string): void;
  error(title: string, message?: string): void;
}

export interface SessionControllerDeps {
  api: SessionApi;
  vault: SessionVault;
  notifier: SessionNotifier;
  now?: () => number;
}

export interface SessionController {
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  /** The in-memory token, for the API client. */
  getToken(): string | null;
  bootstrap(): Promise<void>;
  /** Throws the ApiError from the server so the sign-in form can show it. */
  login(input: LoginInput): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  /** Always ends signed out on this device, even if the server cannot be reached. */
  logout(): Promise<void>;
  /** Signs out every device. Throws if the server could not do it, and stays signed in. */
  logoutAll(): Promise<void>;
  /** Re-reads the profile and plan, for example after a purchase. */
  refreshUser(): Promise<void>;
  /** Called by the API client when the server rejects the session. */
  handleUnauthorized(): Promise<void>;
}

function welcomeBack(user: AuthUser): string {
  const name = user.displayName?.trim();
  return name ? `Welcome back, ${name}.` : "Welcome back.";
}

export function createSessionController(deps: SessionControllerDeps): SessionController {
  const now = deps.now ?? Date.now;
  const listeners = new Set<() => void>();

  let state: SessionState = INITIAL_SESSION_STATE;
  let token: string | null = null;
  // Bumped on every change of who is signed in. Slow requests that started earlier are ignored.
  let epoch = 0;

  function setState(next: SessionState): void {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  }

  async function clearLocal(): Promise<void> {
    epoch += 1;
    token = null;
    setState({ status: "signedOut", user: null, error: null });
    await deps.vault.clear();
  }

  async function startSession(session: AuthSession): Promise<void> {
    epoch += 1;
    token = session.token;
    setState({ status: "signedIn", user: session.user, error: null });

    try {
      await deps.vault.save({ token: session.token, expiresAt: session.expiresAt });
    } catch {
      deps.notifier.warning(
        "Couldn't save your sign-in",
        "You'll need to sign in again the next time you open Synkrave.",
      );
    }
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getToken: () => token,

    async bootstrap() {
      epoch += 1;
      const run = epoch;
      setState({ status: "loading", user: null, error: null });

      const stored = await deps.vault.load();
      if (run !== epoch) {
        return;
      }

      if (stored === null) {
        setState({ status: "signedOut", user: null, error: null });
        return;
      }

      if (Date.parse(stored.expiresAt) <= now()) {
        await deps.vault.clear();
        if (run === epoch) {
          setState({ status: "signedOut", user: null, error: null });
        }
        return;
      }

      token = stored.token;

      try {
        const user = await deps.api.me();
        if (run !== epoch) {
          return;
        }
        setState({ status: "signedIn", user, error: null });
      } catch (error) {
        if (run !== epoch) {
          return;
        }
        if (isUnauthenticated(error)) {
          await clearLocal();
          return;
        }
        setState({ status: "error", user: null, error: userFacingMessage(error) });
      }
    },

    async login(input) {
      const session = await deps.api.login(input);
      await startSession(session);
      deps.notifier.success("Signed in", welcomeBack(session.user));
    },

    async register(input) {
      const session = await deps.api.register(input);
      await startSession(session);
      deps.notifier.success("Account created", "Welcome to Synkrave.");
    },

    async logout() {
      if (token === null && state.status !== "signedIn") {
        return;
      }

      if (token !== null) {
        try {
          await deps.api.logout({ timeoutMs: 5000 });
        } catch {
          // The token expires on its own. Signing out on this device still protects it.
        }
      }

      // If the server rejected the token, handleUnauthorized already signed out and told the person.
      if (state.status === "signedOut") {
        return;
      }

      await clearLocal();
      deps.notifier.info("Signed out", "See you soon.");
    },

    async logoutAll() {
      await deps.api.logoutAll();
      await clearLocal();
      deps.notifier.info("Signed out everywhere", "Every device has been signed out.");
    },

    async refreshUser() {
      if (state.status !== "signedIn") {
        return;
      }
      const run = epoch;
      const user = await deps.api.me();
      if (run !== epoch) {
        return;
      }
      setState({ status: "signedIn", user, error: null });
    },

    async handleUnauthorized() {
      if (state.status === "signedOut") {
        return;
      }
      await clearLocal();
      deps.notifier.warning("Session expired", "Please sign in again to continue.");
    },
  };
}
