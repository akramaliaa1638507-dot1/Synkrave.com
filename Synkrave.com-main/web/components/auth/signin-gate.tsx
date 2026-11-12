"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";

/**
 * The /signin page. Signed out: the normal sign-in screen. Signed in (already, or right after
 * logging in): go to the home page. Could not check (503, offline): a retry, not the form.
 */
export function SignInGate() {
  const router = useRouter();
  const session = useSession();
  const user = session.data;

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  if (user === null) {
    return <AuthScreen />;
  }

  if (user === undefined && session.isError) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center px-5 py-8">
        <h1 className="text-[22px] leading-tight font-semibold tracking-tight">Can&apos;t reach Synkrave</h1>
        <p className="mt-2 text-sm text-muted-foreground">We couldn&apos;t check your sign-in. Try again in a moment.</p>
        <Button
          variant="outline"
          size="lg"
          onClick={() => void session.refetch()}
          disabled={session.isFetching}
          className="mt-6 h-12 w-full rounded-lg"
        >
          {session.isFetching && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Try again
        </Button>
      </main>
    );
  }

  return <div className="min-h-dvh" aria-busy="true" />;
}
