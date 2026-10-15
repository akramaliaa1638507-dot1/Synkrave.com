import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Synkrave",
  description: "Turn a prompt into a blueprint for a website, an automation or an AI agent.",
  // The live site is still the Expo app. Remove this at cutover (Phase 8), or this deployment
  // could be indexed next to it.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
