import React, { useEffect, useRef, useState } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";

/**
 * Google's own "Continue with Google" button (Google Identity Services), web only.
 *
 * Why it replaces the old button on the web: the old flow opened a second window that loaded
 * this whole app again at the redirect address, which is what flashed the login page. Google's
 * button talks to the page directly and hands the sign-in result straight to onCredential, with
 * no redirect and no second copy of the app. The result is the same Google ID token the server
 * already checks (POST /api/auth/google), so the backend does not change.
 *
 * Setup in Google Cloud Console (APIs & Services > Credentials > the same Web client ID):
 * "Authorised JavaScript origins" must list https://www.synkrave.com. The old redirect URI is not
 * used by this button (it stays for the fallback and native flows).
 *
 * If Google's script cannot load or render (ad blocker, blocked domain, slow network), this calls
 * onUnavailable() and the screen falls back to the old button, so sign-in never disappears.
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
  /** Called when Google's button can't be shown, so the screen can use its own button instead. */
  onUnavailable: () => void;
}

export function GoogleSignInButton({ clientId, onCredential, onUnavailable }: GoogleSignInButtonProps) {
  const hostRef = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);

  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    activeHandler = (idToken) => onCredentialRef.current(idToken);
    return () => {
      activeHandler = null;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || width <= 0) return;
    let cancelled = false;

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
          // Google wants a pixel width between 200 and 400.
          width: Math.min(400, Math.max(200, Math.floor(width))),
        });
      })
      .catch(() => {
        if (!cancelled) onUnavailableRef.current();
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, width]);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    setWidth((current) => (Math.abs(current - next) >= 2 ? next : current));
  };

  return (
    <View onLayout={onLayout} style={{ alignItems: "stretch", marginBottom: 16, minHeight: 44 }}>
      {React.createElement("div", {
        ref: (node: HTMLElement | null) => {
          hostRef.current = node;
        },
        // The page declares color-scheme: dark (app/+html.tsx). Google's button lives in an iframe
        // that is "light", and a browser paints an iframe with a white canvas when its colour
        // scheme differs from the page around it. That was the white band behind the button.
        // Saying "light" on the box that holds the iframe makes the two match, so it is see-through.
        style: { display: "flex", justifyContent: "center", minHeight: 44, colorScheme: "light", background: "transparent" },
      })}
    </View>
  );
}
