"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell, PlainShell, type ShellLayout } from "@/components/app/app-shell";
import { HomeScreen } from "@/components/home/home-screen";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";
import type { AuthUser } from "@/lib/api/types";
import { AuthScreen } from "./auth-screen";

/**
 * Decides what a page shows. Client side only, no middleware (see hooks/use-session.ts).
 *
 *   still asking                  a blank dark screen, so a signed-in person never sees a flash of
 *                                 the sign-in form
 *   could not check (503, offline) a retry screen. NOT the sign-in form: the person may be signed in
 *   answered "not signed in"      the sign-in screen
 *   signed in                     the app shell (header, upgrade pill, account menu) around the page
 *
 * The home page passes nothing and gets the home screen. Another page passes renderSignedIn to put
 * its own screen inside the same frame.
 *
 * Pass bare to drop the logo, credits chip and avatar (Account and admin pages). layout picks the
 * screen-filling shells with bottom tabs (home, tabs); tabs adds the bottom tabs to a bare page.
 *
 * A failed background refresh keeps showing whatever was known before, so a short outage never
 * throws a signed-in person onto an error screen.
 */
export function AuthGate({
  renderSignedIn,
  bare = false,
  layout = "page",
  tabs = false,
  signedOutView,
}: {
  renderSignedIn?: (user: AuthUser) => ReactNode;
  bare?: boolean;
  layout?: ShellLayout;
  tabs?: boolean;
  /** Shown instead of the sign-in form when signed out. The home page passes the landing page. */
  signedOutView?: ReactNode;
}) {
  const session = useSession();
  const user = session.data;

  if (user === undefined) {
    if (session.isError) {
      return <SessionProblem onRetry={() => void session.refetch()} retrying={session.isFetching} />;
    }
    return <div className="min-h-dvh" aria-busy="true" />;
  }

  if (user === null) {
    return signedOutView ?? <AuthScreen />;
  }

  const content = renderSignedIn !== undefined ? renderSignedIn(user) : <HomeScreen user={user} />;
  if (bare)
    return (
      <PlainShell tabs={tabs} user={user}>
        {content}
      </PlainShell>
    );
  return (
    <AppShell user={user} layout={layout}>
      {content}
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
