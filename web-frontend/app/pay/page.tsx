import type { Metadata } from "next";
import { PayScreen } from "@/components/plans/pay-screen";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

/** Paddle's "default payment link". The server's checkout URL is this page plus ?_ptxn=. */
export default function Page() {
  return <PayScreen />;
}
