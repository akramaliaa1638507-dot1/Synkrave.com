import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AuthGate } from "@/components/auth/auth-gate";
import { Landing } from "@/components/landing/landing";
import { LandingGate } from "@/components/landing/landing-gate";
import { SESSION_COOKIE_NAME } from "@/lib/session-hint";
import { SITE_DESCRIPTION } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "Synkrave: AI blueprints and starter code from a prompt" },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

/**
 * The home page.
 *
 * The sign-in cookie is only a HINT about what to draw first. It is never proof, and nothing
 * redirects on it, so an expired cookie can never cause a redirect loop.
 *
 *   cookie present  the app. A blank screen while /api/auth/me answers, so a signed-in person never
 *                   sees the landing page. If the answer is "signed out" (expired cookie), the
 *                   landing page is shown, not the sign-in form.
 *   cookie absent   the landing page, fully rendered on the server (crawlers and link previews see it).
 *                   If the client finds a signed-in session anyway, it swaps to the app.
 */
export default async function Home() {
  const cookieStore = await cookies();
  const hasCookie = cookieStore.has(SESSION_COOKIE_NAME);

  if (hasCookie) {
    return <AuthGate layout="home" signedOutView={<Landing />} />;
  }
  return (
    <LandingGate>
      <Landing />
    </LandingGate>
  );
}
