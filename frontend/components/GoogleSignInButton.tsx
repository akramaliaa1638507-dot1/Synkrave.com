import React, { useEffect, useRef, useState } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";

/**
 * Google sign-in for the web, using Google Identity Services (no second window, no redirect).
 *
 * How it looks: the person sees OUR button (the `children`, the same "Continue with Google"
 * button as on native). Google's own button is drawn on top of it, invisible and stretched to the
 * same size, so a tap goes straight to Google. Why not show Google's button itself:
 *   - it draws a white box around itself on a dark page, and
 *   - it replaces the text with the person's name, email and photo when they are signed in to
 *     Google in that browser (Google's personalisation, which can't be switched off).
 * Hiding it behind our own button keeps the screen clean and identical on every browser.
 *
 * The sign-in result is the same Google ID token the server already checks (POST /api/auth/google),
 * so the backend does not change.
 *
 * Setup in Google Cloud Console (APIs & Services > Credentials > the same Web client ID):
 * "Authorised JavaScript origins" must list https://www.synkrave.com.
 *
 * Fallback: until Google's button is ready, the overlay lets taps through, so tapping our button
 * runs its own onPress (the older popup flow). If Google's script can't load at all (ad blocker,
 * blocked domain, slow network) onUnavailable() is called and the screen shows only our button.
 *
 * Native builds never render this: the screen only uses it when Platform.OS === "web".
 */

const GIS_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 8000;

interface CredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize(config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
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

// Google wants initialize() called once per page. The callback it keeps always goes to whichever
// button is on screen right now.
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

export interface GoogleSignInButtonProps {
  clientId: string;
  /** Called with Google's ID token when the person has chosen an account. */
  onCredential: (idToken: string) => void;
  /** Called when Google's button can't be shown, so the screen can use its own button alone. */
  onUnavailable: () => void;
  /** The visible button. Google's invisible button is laid over it. */
  children?: React.ReactNode;
}

// Google's "large" button is about 40-44px tall; the real height is measured after it renders.
const DEFAULT_GIS_HEIGHT = 44;
// Stretch a little past our button so Google's own inner padding never leaves a dead edge.
const OVERSCAN = 1.06;

export function GoogleSignInButton({ clientId, onCredential, onUnavailable, children }: GoogleSignInButtonProps) {
  const hostRef = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  const [naturalHeight, setNaturalHeight] = useState(DEFAULT_GIS_HEIGHT);

  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  // Google's button width: at most 400 (Google's limit), at least 200.
  const gisWidth = Math.min(400, Math.max(200, Math.floor(size.width)));

  useEffect(() => {
    if (Platform.OS !== "web") return;
    activeHandler = (idToken) => onCredentialRef.current(idToken);
    return () => {
      activeHandler = null;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || size.width <= 0) return;
    let cancelled = false;
    let measureTimer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("Google sign-in script timed out.")), LOAD_TIMEOUT_MS);
    });

    Promise.race([loadGisScript(), timeout])
      .then(() => {
        if (cancelled) return;
        const api = window.google?.accounts?.id;
        const host = hostRef.current;
        if (!api || !host) {
          onUnavailableRef.current();
          return;
        }
        ensureInitialized(api, clientId);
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
        if (!cancelled) onUnavailableRef.current();
      });

    return () => {
      cancelled = true;
      if (measureTimer !== undefined) clearTimeout(measureTimer);
    };
  }, [clientId, gisWidth, size.width]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const next = { width: Math.round(width), height: Math.round(height) };
    setSize((current) =>
      Math.abs(current.width - next.width) >= 2 || Math.abs(current.height - next.height) >= 2 ? next : current,
    );
  };

  // Place Google's button centred over our button and scale it to cover it exactly.
  const scaleX = size.width > 0 ? (size.width / gisWidth) * OVERSCAN : 1;
  const scaleY = size.height > 0 ? (size.height / naturalHeight) * OVERSCAN : 1;

  return (
    <View onLayout={onLayout} style={{ position: "relative" }}>
      {children}
      {React.createElement("div", {
        ref: (node: HTMLElement | null) => {
          hostRef.current = node;
        },
        "aria-hidden": ready ? undefined : true,
        style: {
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
          // Until Google's button is ready, taps fall through to our own button.
          pointerEvents: ready ? "auto" : "none",
          overflow: "visible",
        },
      })}
    </View>
  );
}
