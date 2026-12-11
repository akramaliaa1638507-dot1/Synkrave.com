import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/app/brand-mark";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center px-5 py-8">
      <BrandMark />
      <h1 className="mt-8 text-[22px] leading-tight font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">This address does not exist, or it has moved.</p>
      <Link
        href="/"
        className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-colors outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
      >
        Go to the home page
      </Link>
    </main>
  );
}
