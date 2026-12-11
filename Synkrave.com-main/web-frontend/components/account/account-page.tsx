"use client";

import { AccountScreen } from "@/components/account/account-screen";
import { AuthGate } from "@/components/auth/auth-gate";

/** The signed-in frame (header, menu) around the Account screen. Signed-out visitors get the sign-in screen. */
export function AccountPage() {
  return <AuthGate bare tabs renderSignedIn={(user) => <AccountScreen user={user} />} />;
}
