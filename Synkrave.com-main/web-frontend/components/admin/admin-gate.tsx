"use client";

import type { ReactNode } from "react";
import { AuthGate } from "@/components/auth/auth-gate";
import type { AuthUser } from "@/lib/api/types";

/**
 * Wraps every admin screen. This only hides the screens from people who are not admins. The real
 * check is on the server: every /api/admin route needs the admin role and re-reads it from the
 * database on each request. Ported from mobile-app/app/admin/_layout.tsx.
 */
export function AdminGate({ children }: { children: (user: AuthUser) => ReactNode }) {
  return (
    <AuthGate
      bare
      renderSignedIn={(user) =>
        user.role === "admin" ? (
          children(user)
        ) : (
          <p className="py-16 text-center text-sm">You don&apos;t have access to this page.</p>
        )
      }
    />
  );
}
