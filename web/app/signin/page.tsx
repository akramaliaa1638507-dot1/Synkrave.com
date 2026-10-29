import type { Metadata } from "next";
import { SignInGate } from "@/components/auth/signin-gate";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
  alternates: { canonical: "/signin" },
};

export default function SignInPage() {
  return <SignInGate />;
}
