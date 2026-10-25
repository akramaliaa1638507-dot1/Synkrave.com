"use client";

import { LoaderCircle } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";
import { AuthScreen } from "./auth-screen";

/**
 * Decides what the home page shows. Client side only, no middleware (see hooks/use-session.ts).
 *
 *   still asking                  a blank dark screen, so a signed-in person never sees a flash of
 *                                 the sign-in form
 *   could not check (503, offline) a retry screen. NOT the sign-in form: the person may be signed in
 *   answered "not signed in"      the sign-in screen
 *   signed in                     the app shell (header, upgrade pill, account menu) around a placeholder
 *                                 home. The real home screen is built in a later step
 *
 * A failed background refresh keeps showing whatever was known before, so a short outage never
 * throws a signed-in person onto an error screen.
 */
export function AuthGate() {
  const session = useSession();
  const user = session.data;

  if (user === undefined) {
    if (session.isError) {
      return <SessionProblem onRetry={() => void session.refetch()} retrying={session.isFetching} />;
    }
    return <div className="min-h-dvh" aria-busy="true" />;
  }

  if (user === null) {
    return <AuthScreen />;
  }

  return (
    <AppShell user={user}>
      <h1 className="text-[22px] leading-tight font-semibold tracking-tight">You&apos;re signed in</h1>
      <p className="mt-2 text-sm text-muted-foreground">The home screen is built in the next step.</p>
    </AppShell>
  );
}

function SessionProblem({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center px-5 py-8">
      <h1 className="text-[22px] leading-tight font-semibold tracking-tight">Can&apos;t reach Synkrave</h1>
      <p className="mt-2 text-sm text-muted-foreground">We couldn&apos;t check your sign-in. Try again in a moment.</p>
      <Button variant="outline" size="lg" onClick={onRetry} disabled={retrying} className="mt-6 h-12 w-full rounded-lg">
        {retrying && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Try again
      </Button>
    </main>
  );
}
