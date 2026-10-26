"use client";

import { AuthGate } from "@/components/auth/auth-gate";
import { PlansScreen } from "@/components/plans/plans-screen";

/** The signed-in frame (header, menu) around the Plans screen. Signed-out visitors get the sign-in screen. */
export function PlansPage() {
  return <AuthGate renderSignedIn={(user) => <PlansScreen user={user} />} />;
}
