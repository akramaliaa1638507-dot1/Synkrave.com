"use client";

import Link from "next/link";
import { PasskeysSection } from "@/components/account/passkeys-section";
import { AuthGate } from "@/components/auth/auth-gate";

export function PasskeysPage() {
  return (
    <AuthGate
      renderSignedIn={(user) => (
        <div className="flex flex-col gap-4">
          <Link href="/" className="text-sm text-brand hover:underline">
            Back
          </Link>
          <h1 className="text-2xl font-bold">Passkeys</h1>
          <PasskeysSection userId={user.id} />
        </div>
      )}
    />
  );
}
