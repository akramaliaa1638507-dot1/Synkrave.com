"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ChevronsRight, CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLogin, useRegister } from "@/hooks/use-auth-actions";
import { describeAuthError, NO_PROBLEM, type FormProblem } from "@/lib/auth/messages";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, isValidEmail } from "@/lib/auth/rules";
import { BRAND } from "@/lib/brand";

type Mode = "signIn" | "register";

/**
 * Sign in and create account on one screen, email and password only.
 *
 * It does not navigate after success. useLogin and useRegister write the user into the session
 * query, and AuthGate then swaps this screen for the signed-in view. The layout is one screen high
 * (min-h-dvh, content centred) so nothing needs to scroll on a normal phone.
 *
 * Not here yet: "Forgot password?" (comes with the reset screens) and Google sign-in (cannot work
 * on a preview address until the web origin is registered with Google).
 */
export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [problem, setProblem] = useState<FormProblem>(NO_PROBLEM);

  const login = useLogin();
  const register = useRegister();
  const pending = login.isPending || register.isPending;
  const isRegister = mode === "register";

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();

  // Focus the email field on a computer. Not on a phone: the keyboard would open at once and
  // cover half of the screen before the person has even seen it.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      emailRef.current?.focus();
    }
  }, []);

  function clearProblem() {
    setProblem((current) => (current === NO_PROBLEM ? current : NO_PROBLEM));
  }

  function switchMode(next: Mode) {
    setMode(next);
    setProblem(NO_PROBLEM);
    setPassword("");
    setShowPassword(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const trimmedEmail = email.trim();
    const emailMessage = isValidEmail(trimmedEmail) ? null : "Enter a valid email address.";
    let passwordMessage: string | null = null;
    if (password.length === 0) {
      passwordMessage = isRegister ? `Use at least ${MIN_PASSWORD_LENGTH} characters.` : "Enter your password.";
    } else if (isRegister && password.length < MIN_PASSWORD_LENGTH) {
      passwordMessage = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    }

    if (emailMessage !== null || passwordMessage !== null) {
      setProblem({ banner: null, email: emailMessage, password: passwordMessage, flagFields: false });
      (emailMessage !== null ? emailRef : passwordRef).current?.focus();
      return;
    }

    setProblem(NO_PROBLEM);
    const handlers = {
      onError: (error: unknown) => {
        setProblem(describeAuthError(error));
      },
    };
    if (isRegister) {
      register.mutate({ email: trimmedEmail, password }, handlers);
    } else {
      login.mutate({ email: trimmedEmail, password }, handlers);
    }
  }

  const emailInvalid = problem.email !== null || problem.flagFields;
  const passwordInvalid = problem.password !== null || problem.flagFields;
  const submitLabel = pending
    ? isRegister
      ? "Creating account"
      : "Signing in"
    : isRegister
      ? "Create account"
      : "Sign in";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col px-5 pt-4 pb-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <ChevronsRight aria-hidden="true" className="size-6 text-brand" />
          {BRAND.name}
        </div>
        <button
          type="button"
          onClick={() => switchMode(isRegister ? "signIn" : "register")}
          disabled={pending}
          className="py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none"
        >
          {isRegister ? "Sign in" : "Create account"}
        </button>
      </header>

      <main className="flex flex-1 flex-col justify-center py-6">
        <h1 className="mb-6 text-[28px] leading-tight font-semibold tracking-tight">
          {isRegister ? "Create your account" : "Sign in"}
        </h1>

        {problem.banner !== null && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-[13px] leading-snug text-destructive"
          >
            <CircleAlert aria-hidden="true" className="mt-px size-[18px] shrink-0" />
            <span>{problem.banner}</span>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit}>
          <div>
            <label htmlFor={emailId} className="mb-1.5 block text-[13px] font-medium text-foreground/80">
              Email
            </label>
            <Input
              ref={emailRef}
              id={emailId}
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
                clearProblem();
              }}
              aria-invalid={emailInvalid}
              aria-describedby={problem.email !== null ? emailErrorId : undefined}
              disabled={pending}
            />
            <p id={emailErrorId} className="mt-1.5 h-4 text-xs text-destructive">
              {problem.email}
            </p>
          </div>

          <div>
            <label htmlFor={passwordId} className="mb-1.5 block text-[13px] font-medium text-foreground/80">
              Password
            </label>
            <div className="relative">
              <Input
                ref={passwordRef}
                id={passwordId}
                type={showPassword ? "text" : "password"}
                autoComplete={isRegister ? "new-password" : "current-password"}
                placeholder={isRegister ? `At least ${MIN_PASSWORD_LENGTH} characters` : "Password"}
                maxLength={MAX_PASSWORD_LENGTH}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  clearProblem();
                }}
                aria-invalid={passwordInvalid}
                aria-describedby={problem.password !== null ? passwordErrorId : undefined}
                disabled={pending}
                className="pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword((shown) => !shown)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="size-[18px]" />
                ) : (
                  <Eye aria-hidden="true" className="size-[18px]" />
                )}
              </button>
            </div>
            <p id={passwordErrorId} className="mt-1.5 h-4 text-xs text-destructive">
              {problem.password}
            </p>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={pending}
            aria-busy={pending}
            className="mt-2 h-12 w-full rounded-lg text-[15px] font-semibold"
          >
            {pending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            {submitLabel}
          </Button>
        </form>
      </main>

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
    </div>
  );
}
