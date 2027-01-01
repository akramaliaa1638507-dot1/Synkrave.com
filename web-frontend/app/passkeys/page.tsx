import type { Metadata } from "next";
import { PasskeysPage } from "@/components/account/passkeys-page";

export const metadata: Metadata = { title: "Passkeys", robots: { index: false, follow: false } };

export default function Page() {
  return <PasskeysPage />;
}
