import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Text field. 16px text on purpose: iPhone Safari zooms the whole page when a field with smaller
 * text gets focus.
 */
function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "h-12 w-full min-w-0 rounded-lg border border-input bg-background px-3.5 text-base text-foreground outline-none transition-colors",
        "placeholder:text-muted-foreground/60 hover:border-muted-foreground/40",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
        "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20",
        "disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
