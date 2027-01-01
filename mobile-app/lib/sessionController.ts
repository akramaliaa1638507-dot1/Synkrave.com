import {
  isUnauthenticated,
  userFacingMessage,
  type AuthSession,
  type AuthUser,
  type CallOptions,
  type LoginInput,
  type RegisterInput,
} from "./api";

export const SESSION_STORAGE_KEY = "synkrave.session.v1";

// Start-up check of the saved sign-in: when the server can't answer (a waking-up database, a
// brief network drop), try again a couple of times before giving up. Only a real 401 signs the
// person out; anything else keeps the saved sign-in.
const BOOTSTRAP_ATTEMPTS = 3;
const BOOTSTRAP_RETRY_MS = 1500;

// Fixed: this was `\$` (a literal dollar-sign character to match) instead of the intended
// end-of-string anchor `$`. No real base64url session token ever contains a literal "$",
// so this check could never match a real token — every stored session was treated as
// corrupt and silently discarded on every app restart, forcing re-login every time.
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
      }

      try {
        await storage.removeItem(SESSION_STORAGE_KEY);
      } catch {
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
      }
    },
  };
}

export type SessionStatus = "loading" | "signedOut" | "signedIn" | "error";

export interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  error: string | null;
}

export const INITIAL_SESSION_STATE: SessionState = { status: "loading", user: null, error: null };

export interface SessionApi {
  login(input: LoginInput): Promise<AuthSession>;
  register(input: RegisterInput): Promise<AuthSession>;
  loginWithGoogle(idToken: string, options?: CallOptions): Promise<AuthSession>;
  loginWithPasskey(): Promise<AuthSession>;
  logout(options?: CallOptions): Promise<void>;
  logoutAll(options?: CallOptions): Promise<void>;
  deleteAccount(password?: string, options?: CallOptions): Promise<void>;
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
  /**
   * True on the web: the session lives in an HttpOnly cookie the browser sends by itself, so the
   * app never holds or stores a token (lib/cookieSession.ts). False on native: Bearer token kept
   * in the vault.
   */
  cookieMode?: boolean;
}

export interface SessionController {
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  getToken(): string | null;
  bootstrap(): Promise<void>;
  login(input: LoginInput): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  loginWithGoogle(idToken: string): Promise<void>;
  loginWithPasskey(): Promise<void>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  deleteAccount(password?: string): Promise<void>;
  refreshUser(): Promise<void>;
  handleUnauthorized(): Promise<void>;
}

function welcomeBack(user: AuthUser): string {
  const name = user.displayName?.trim();
  return name ? `Welcome back, ${name}.` : "Welcome back.";
}

export function createSessionController(deps: SessionControllerDeps): SessionController {
  const now = deps.now ?? Date.now;
  const cookieMode = deps.cookieMode ?? false;
  const listeners = new Set<() => void>();

  let state: SessionState = INITIAL_SESSION_STATE;
  let token: string | null = null;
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
    token = session.token ?? null;
    setState({ status: "signedIn", user: session.user, error: null });

    if (cookieMode || session.token === undefined) {
      // The session is in the HttpOnly cookie. Make sure no old token is left in storage.
      await deps.vault.clear();
      return;
    }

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

      if (cookieMode) {
        // Web: whether anyone is signed in is the server's answer, because the cookie is not
        // readable here. A token left in storage by an older version is removed (people sign in
        // once more after the switch to cookies).
        if (stored !== null) {
          await deps.vault.clear();
          if (run !== epoch) {
            return;
          }
        }
      } else {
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
      }

      let lastError: unknown = null;
      for (let attempt = 0; attempt < BOOTSTRAP_ATTEMPTS; attempt += 1) {
        try {
          const user = await deps.api.me();
          if (run !== epoch) {
            return;
          }
          setState({ status: "signedIn", user, error: null });
          return;
        } catch (error) {
          if (run !== epoch) {
            return;
          }
          if (isUnauthenticated(error)) {
            await clearLocal();
            return;
          }
          lastError = error;
          if (attempt < BOOTSTRAP_ATTEMPTS - 1) {
            await new Promise<void>((resolve) => setTimeout(resolve, BOOTSTRAP_RETRY_MS * (attempt + 1)));
            if (run !== epoch) {
              return;
            }
          }
        }
      }
      setState({ status: "error", user: null, error: userFacingMessage(lastError, "Couldn't verify your session.") });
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

    async loginWithGoogle(idToken) {
      const session = await deps.api.loginWithGoogle(idToken);
      await startSession(session);
      deps.notifier.success("Signed in with Google", welcomeBack(session.user));
    },

    async loginWithPasskey() {
      const session = await deps.api.loginWithPasskey();
      await startSession(session);
      deps.notifier.success("Signed in with passkey", welcomeBack(session.user));
    },

    async logout() {
      if (token === null && state.status !== "signedIn") {
        return;
      }

      if (token !== null || cookieMode) {
        // On the web the server must clear the cookie, so the call is made even without a token.
        try {
          await deps.api.logout();
        } catch {
        }
      }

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

    /**
     * Deletes the account server-side, then clears all local session state the same way
     * logout does. Does NOT catch or swallow errors — in particular, ApiError with code
     * "password_required" must reach the caller (app/account.tsx) unmodified, so the
     * confirmation modal can show "enter your password" instead of a generic failure.
     */
    async deleteAccount(password) {
      await deps.api.deleteAccount(password);
      await clearLocal();
      deps.notifier.info("Account deleted", "Your account and its data have been removed.");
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
