"use client";

import type { ReactNode } from "react";
import { BrandMark } from "@/components/app/brand-mark";
import { BRAND } from "@/lib/brand";

interface AuthShellProps {
  /** The quiet link in the top right corner (Create account, Sign in). */
  actionLabel: string;
  onAction: () => void;
  actionDisabled?: boolean;
  /** The Terms and Privacy line at the bottom. Off on the password reset screens. */
  showLegal?: boolean;
  children: ReactNode;
}

/** The frame every auth screen shares: logo, one corner link, content centred, legal line. */
export function AuthShell({ actionLabel, onAction, actionDisabled = false, showLegal = true, children }: AuthShellProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col px-5 pt-4 pb-4">
      <header className="flex items-center justify-between">
        <BrandMark size="sm" />
        <button
          type="button"
          onClick={onAction}
          disabled={actionDisabled}
          className="py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none"
        >
          {actionLabel}
        </button>
      </header>

      <main className="flex flex-1 flex-col justify-center py-6">{children}</main>

      {showLegal && (
        <footer>
          <p className="pt-3 text-center text-xs leading-relaxed text-muted-foreground/80">
            By continuing, you agree to the{" "}
            <a
              href={BRAND.termsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-foreground"
            >
              Terms
            </a>{" "}
            and{" "}
            <a
              href={BRAND.privacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-foreground"
            >
              Privacy Policy
            </a>
            .
          </p>
        </footer>
      )}
    </div>
  );
}
