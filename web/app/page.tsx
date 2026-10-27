import { AuthGate } from "@/components/auth/auth-gate";

/** The home page is the sign-in screen for a signed-out visitor, as in the Expo app. */
export default function Home() {
  return <AuthGate layout="home" />;
}
