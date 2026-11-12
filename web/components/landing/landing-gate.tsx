"use client";

import type { ReactNode } from "react";
import { AuthGate } from "@/components/auth/auth-gate";
import { useSession } from "@/hooks/use-session";

/**
 * Wraps the server-rendered landing page for visitors whose browser sent no sign-in cookie.
 * Normally nothing changes. If the session check finds a signed-in person anyway, the app is
 * shown instead. While it is still asking, or if it cannot check, the landing page stays.
 */
export function LandingGate({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.data) {
    return <AuthGate layout="home" />;
  }
  return <>{children}</>;
}
