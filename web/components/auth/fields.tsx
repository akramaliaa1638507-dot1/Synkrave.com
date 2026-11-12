"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type InputProps = Omit<ComponentProps<"input">, "id" | "aria-invalid" | "aria-describedby">;

interface TextFieldProps extends InputProps {
  label: string;
  /** Text under the field. The row keeps its height when empty, so the form does not jump. */
  error: string | null;
  /** Mark the field as invalid even when there is no text for it. */
  invalid?: boolean;
  /** Something placed inside the field on the right (the show-password button). */
  trailing?: ReactNode;
}

export function TextField({ label, error, invalid = false, trailing, ...inputProps }: TextFieldProps) {
  const id = useId();
  const errorId = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-foreground/80">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          aria-invalid={invalid || error !== null}
          aria-describedby={error !== null ? errorId : undefined}
          {...inputProps}
        />
        {trailing}
      </div>
      <p id={errorId} className="mt-1.5 h-4 text-xs text-destructive">
        {error}
      </p>
    </div>
  );
}

type PasswordFieldProps = Omit<TextFieldProps, "type" | "trailing" | "label"> & { label?: string };

/** A password field with a show and hide button. Remount it (change its key) to hide it again. */
export function PasswordField({ label = "Password", className, ...props }: PasswordFieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      label={label}
      type={shown ? "text" : "password"}
      className={cn("pr-12", className)}
      trailing={
        <button
          type="button"
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {shown ? <EyeOff aria-hidden="true" className="size-[18px]" /> : <Eye aria-hidden="true" className="size-[18px]" />}
        </button>
      }
      {...props}
    />
  );
}
