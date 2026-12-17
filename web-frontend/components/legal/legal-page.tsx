import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The frame of a legal page (Terms, Privacy): back link, title, date, a short note, numbered
 * sections and a footer. Public pages: no sign-in needed. Ported from the static terms.html and
 * privacy.html of the live site; the wording is theirs and is not changed here.
 */
export function LegalPage({
  title,
  updated,
  note,
  other,
  children,
}: {
  title: string;
  updated: string;
  note: string;
  other: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-[720px] px-5 pt-8 pb-16">
      <Link
        href="/"
        className="text-base font-semibold text-brand outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        &larr; Back to Synkrave
      </Link>
      <h1 className="mt-7 mb-1.5 text-[32px] leading-tight font-bold">{title}</h1>
      <p className="mb-6 text-muted-foreground">Last updated: {updated}</p>

      <div className="rounded-xl border bg-card px-4 py-3.5">
        <p className="leading-relaxed text-foreground/85">{note}</p>
      </div>

      {children}

      <footer className="mt-12 text-sm text-muted-foreground">
        <Link href={other.href} className="text-brand hover:underline">
          {other.label}
        </Link>{" "}
        &middot;{" "}
        <a href="https://www.synkrave.com" className="text-brand hover:underline">
          synkrave.com
        </a>
      </footer>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9 border-t pt-2">
      <h2 className="mb-2 text-xl font-bold">{title}</h2>
      <div className="flex flex-col gap-3 leading-relaxed text-foreground/85">{children}</div>
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc pl-5 [&>li]:my-1.5">{children}</ul>;
}

export function MailLink() {
  return (
    <a href="mailto:support@synkrave.com" className="text-brand hover:underline">
      support@synkrave.com
    </a>
  );
}
