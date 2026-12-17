"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";

/**
 * "Continue with Google" using Google Identity Services (no redirect, no second window).
 * Ported from mobile-app/components/GoogleSignInButton.tsx.
 *
 * The person sees OUR button. Google's own button is drawn on top of it, almost invisible and
 * stretched to the same size, so a tap goes straight to Google. Google's button is not shown
 * itself because it draws a white box on a dark page and swaps its text for the person's name and
 * photo when they are signed in to Google in that browser.
 *
 * Needs NEXT_PUBLIC_GOOGLE_CLIENT_ID (the same Web client ID as GOOGLE_CLIENT_ID on the backend)
 * and https://www.synkrave.com under "Authorised JavaScript origins" in Google Cloud Console.
 * Without the client ID, or if Google's script cannot load (ad blocker, blocked network), this
 * renders nothing and the email form works on its own.
 */

const GIS_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 15000;
const CLIENT_ID = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "").trim();
const DEFAULT_GIS_HEIGHT = 44;
const OVERSCAN = 1.06;

interface GoogleIdApi {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    ux_mode?: "popup" | "redirect";
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      type?: "standard" | "icon";
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill";
      logo_alignment?: "left" | "center";
      width?: number;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdApi } };
  }
}

let scriptPromise: Promise<void> | null = null;

/** Forget a script that never finished loading, so a retry starts from scratch. */
function resetGisScript(): void {
  scriptPromise = null;
  document.querySelectorAll(`script[src="${GIS_SRC}"]`).forEach((node) => node.remove());
}

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = GIS_SRC;
    element.async = true;
    element.defer = true;
    element.onload = () => resolve();
    element.onerror = () => {
      scriptPromise = null;
      element.remove();
      reject(new Error("Google sign-in script failed to load."));
    };
    document.head.appendChild(element);
  });
  return scriptPromise;
}

// Google wants initialize() once per page. Its callback always goes to the button on screen now.
let initializedClientId: string | null = null;
let activeHandler: ((idToken: string) => void) | null = null;

function ensureInitialized(api: GoogleIdApi, clientId: string): void {
  if (initializedClientId === clientId) return;
  api.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential && activeHandler) activeHandler(response.credential);
    },
    auto_select: false,
    cancel_on_tap_outside: true,
    ux_mode: "popup",
  });
  initializedClientId = clientId;
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
      <path
        fill="#4285F4"
        d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.8741 2.6836-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.8591-3.0477.8591-2.3436 0-4.3282-1.5827-5.0359-3.7104H.9573v2.3318C2.4382 15.9832 5.4818 18 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.9641 10.71c-.18-.54-.2827-1.1168-.2827-1.71s.1027-1.17.2827-1.71V4.9582H.9573C.3477 6.1732 0 7.5477 0 9s.3477 2.8268.9573 4.0418L3.9641 10.71z"
      />
      <path
        fill="#EA4335"
        d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.4259 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.9641 7.29C4.6718 5.1623 6.6564 3.5795 9 3.5795z"
      />
    </svg>
  );
}

export function GoogleSignIn({
  onCredential,
  busy,
  disabled = false,
}: {
  /** Called with Google's ID token once the person has chosen an account. */
  onCredential: (idToken: string) => void;
  busy: boolean;
  disabled?: boolean;
}): ReactNode {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  // True when Google's script did not load (slow network, blocker). The button stays on screen and
  // a tap tries again, instead of the whole option silently disappearing.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [naturalHeight, setNaturalHeight] = useState(DEFAULT_GIS_HEIGHT);

  const onCredentialRef = useRef(onCredential);
  // Keep the latest callback in the ref after each render (not during it, which React forbids).
  useEffect(() => {
    onCredentialRef.current = onCredential;
  });

  // Google's button width: at most 400 (Google's limit), at least 200.
  const gisWidth = Math.min(400, Math.max(200, Math.floor(size.width)));

  useEffect(() => {
    activeHandler = (idToken) => onCredentialRef.current(idToken);
    return () => {
      activeHandler = null;
    };
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (wrap === null) return;
    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      const next = { width: Math.round(rect.width), height: Math.round(rect.height) };
      setSize((current) => (Math.abs(current.width - next.width) >= 2 || Math.abs(current.height - next.height) >= 2 ? next : current));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (CLIENT_ID === "" || size.width <= 0) return;
    let cancelled = false;
    let measureTimer: ReturnType<typeof setTimeout> | undefined;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
      timeoutTimer = setTimeout(() => reject(new Error("Google sign-in script timed out.")), LOAD_TIMEOUT_MS);
    });

    Promise.race([loadGisScript(), timeout])
      .then(() => {
        if (cancelled) return;
        const api = window.google?.accounts?.id;
        const host = hostRef.current;
        if (!api || !host) {
          setFailed(true);
          return;
        }
        ensureInitialized(api, CLIENT_ID);
        host.innerHTML = "";
        api.renderButton(host, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: gisWidth,
        });
        measureTimer = setTimeout(() => {
          if (cancelled) return;
          const rendered = host.firstElementChild as HTMLElement | null;
          const height = rendered?.offsetHeight ?? 0;
          if (height > 0) setNaturalHeight(height);
          setReady(true);
        }, 120);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (timeoutTimer !== undefined) clearTimeout(timeoutTimer);
      });

    return () => {
      cancelled = true;
      if (measureTimer !== undefined) clearTimeout(measureTimer);
      if (timeoutTimer !== undefined) clearTimeout(timeoutTimer);
    };
  }, [gisWidth, size.width, attempt]);

  if (CLIENT_ID === "") return null;

  const retry = () => {
    resetGisScript();
    setReady(false);
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  const scaleX = size.width > 0 ? (size.width / gisWidth) * OVERSCAN : 1;
  const scaleY = size.height > 0 ? (size.height / naturalHeight) * OVERSCAN : 1;
  const blocked = busy || disabled;

  return (
    <div className="mt-5">
      <div className="mb-5 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div ref={wrapRef} className="relative overflow-hidden rounded-lg">
        {failed ? (
          <button
            type="button"
            onClick={retry}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border bg-card text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <GoogleMark />
            Continue with Google
          </button>
        ) : (
          <div
            aria-hidden="true"
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-lg border bg-card text-[15px] font-semibold"
          >
            {busy ? <LoaderCircle className="size-[18px] animate-spin" /> : <GoogleMark />}
            {busy ? "Signing in with Google" : "Continue with Google"}
          </div>
        )}
        <div
          ref={hostRef}
          role="presentation"
          style={{
            position: "absolute",
            left: Math.round((size.width - gisWidth) / 2),
            top: Math.round((size.height - naturalHeight) / 2),
            width: gisWidth,
            height: naturalHeight,
            transform: `scale(${scaleX}, ${scaleY})`,
            transformOrigin: "50% 50%",
            // Almost invisible but still clickable (opacity 0 can make some browsers skip it).
            opacity: 0.01,
            colorScheme: "light",
            pointerEvents: ready && !blocked && !failed ? "auto" : "none",
          }}
        />
      </div>
      {failed && (
        <p role="status" className="mt-2 text-center text-[13px] text-muted-foreground">
          Google sign-in could not load. Check your connection and tap the button to try again.
        </p>
      )}
    </div>
  );
}
