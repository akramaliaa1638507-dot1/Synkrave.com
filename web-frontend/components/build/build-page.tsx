"use client";

import { AuthGate } from "@/components/auth/auth-gate";
import { BuildScreen } from "@/components/build/build-screen";

/** The signed-in frame around one build. Signed-out visitors get the sign-in screen. */
export function BuildPage({ jobId }: { jobId: string }) {
  return <AuthGate renderSignedIn={(user) => <BuildScreen userId={user.id} jobId={jobId} />} />;
}
