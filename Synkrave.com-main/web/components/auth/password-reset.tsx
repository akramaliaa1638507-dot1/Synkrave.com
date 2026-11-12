"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useForgotPassword, useResetPassword } from "@/hooks/use-password-reset";
import { describeAuthError, NO_PROBLEM, type FormProblem } from "@/lib/auth/messages";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, isValidEmail } from "@/lib/auth/rules";
import { FormBanner } from "./banner";
import { PasswordField, TextField } from "./fields";

/** Same as OTP_RESEND_COOLDOWN_SECONDS in backend/src/lib/otp.ts. */
const RESEND_SECONDS = 60;
const CODE_LENGTH = 6;

type Step = "email" | "code";

interface PasswordResetProps {
  initialEmail: string;
  /** Back to sign in without changing the password. */
  onBack: (email: string) => void;
  /** The password was changed. The person is signed out everywhere and must sign in again. */
  onDone: (email: string) => void;
}

/**
 * Two steps: ask for a code by email, then enter the code and a new password.
 *
 * The backend answers the same way whether or not the email has an account, so the second step
 * always opens and the words say "if an account exists". The page must never reveal which emails
 * are registered.
 */
export function PasswordReset({ initialEmail, onBack, onDone }: PasswordResetProps) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [problem, setProblem] = useState<FormProblem>(NO_PROBLEM);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const forgot = useForgotPassword();
  const reset = useResetPassword();
  const pending = forgot.isPending || reset.isPending;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function clearMessages() {
    setProblem((current) => (current === NO_PROBLEM ? current : NO_PROBLEM));
    setNotice(null);
  }

  function requestCode(trimmedEmail: string, isResend: boolean) {
    forgot.mutate(
      { email: trimmedEmail },
      {
        onSuccess: () => {
          setCooldown(RESEND_SECONDS);
          if (isResend) {
            setNotice("A new code is on its way.");
          } else {
            setStep("code");
          }
        },
        onError: (error) => {
          setProblem(describeAuthError(error));
        },
      },
    );
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setProblem({ ...NO_PROBLEM, email: "Enter a valid email address." });
      return;
    }
    setEmail(trimmed);
    clearMessages();
    requestCode(trimmed, false);
  }

  function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const codeOk = code.length === CODE_LENGTH;
    const passwordMessage = newPassword.length < MIN_PASSWORD_LENGTH ? `Use at least ${MIN_PASSWORD_LENGTH} characters.` : null;
    if (!codeOk || passwordMessage !== null) {
      setProblem({
        ...NO_PROBLEM,
        banner: codeOk ? null : "Enter the 6-digit code.",
        password: passwordMessage,
        flagFields: !codeOk,
      });
      return;
    }

    clearMessages();
    reset.mutate(
      { email, code, newPassword },
      {
        onSuccess: () => {
          onDone(email);
        },
        onError: (error) => {
          setProblem(describeAuthError(error));
        },
      },
    );
  }

  function handleResend() {
    if (cooldown > 0 || pending) return;
    clearMessages();
    requestCode(email, true);
  }

  function handleChangeEmail() {
    setStep("email");
    setCode("");
    setNewPassword("");
    setCooldown(0);
    clearMessages();
  }

  if (step === "email") {
    return (
      <>
        <h1 className="mb-2.5 text-[28px] leading-tight font-semibold tracking-tight">Reset your password</h1>
        <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
          Enter your email and we will send you a 6-digit code.
        </p>

        {problem.banner !== null && <FormBanner tone="error">{problem.banner}</FormBanner>}

        <form noValidate onSubmit={handleEmailSubmit}>
          <TextField
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="name@company.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearMessages();
            }}
            error={problem.email}
            disabled={pending}
          />
          <Button
            type="submit"
            size="lg"
            disabled={pending}
            aria-busy={pending}
            className="mt-1.5 h-12 w-full rounded-lg text-[15px] font-semibold"
          >
            {pending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            {pending ? "Sending" : "Send code"}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => onBack(email.trim())}
          disabled={pending}
          className="mt-4 self-center text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none"
        >
          Back to sign in
        </button>
      </>
    );
  }

  return (
    <>
      <h1 className="mb-2.5 text-[28px] leading-tight font-semibold tracking-tight">Check your email</h1>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        If an account exists for <span className="font-medium break-all text-foreground">{email}</span>, a 6-digit code is
        on its way. It works for 10 minutes.
      </p>

      {problem.banner !== null && <FormBanner tone="error">{problem.banner}</FormBanner>}
      {notice !== null && problem.banner === null && <FormBanner tone="info">{notice}</FormBanner>}

      <form noValidate onSubmit={handleResetSubmit}>
        <TextField
          label="Code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH));
            clearMessages();
          }}
          error={null}
          invalid={problem.flagFields}
          disabled={pending}
          className="text-xl tracking-[0.4em] tabular-nums"
        />
        <PasswordField
          label="New password"
          autoComplete="new-password"
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          maxLength={MAX_PASSWORD_LENGTH}
          value={newPassword}
          onChange={(event) => {
            setNewPassword(event.target.value);
            clearMessages();
          }}
          error={problem.password}
          disabled={pending}
        />
        <Button
          type="submit"
          size="lg"
          disabled={pending}
          aria-busy={pending}
          className="mt-1.5 h-12 w-full rounded-lg text-[15px] font-semibold"
        >
          {reset.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {reset.isPending ? "Resetting" : "Reset password"}
        </Button>
      </form>

      <div className="mt-4 flex items-center justify-between text-[13px] text-muted-foreground">
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0 || pending}
          className="transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
        <button
          type="button"
          onClick={handleChangeEmail}
          disabled={pending}
          className="transition-colors hover:text-foreground disabled:pointer-events-none"
        >
          Use a different email
        </button>
      </div>
    </>
  );
        }
