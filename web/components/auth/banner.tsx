import type { ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** A short message above a form. "error" is read out at once, "info" politely. */
export function FormBanner({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "mb-4 flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-snug",
        tone === "error"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-border bg-secondary text-foreground",
      )}
    >
      <Icon aria-hidden="true" className="mt-px size-[18px] shrink-0" />
      <span>{children}</span>
    </div>
  );
}
