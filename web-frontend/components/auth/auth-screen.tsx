"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Fingerprint, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGoogleLogin, useLogin, useRegister } from "@/hooks/use-auth-actions";
import { describeAuthError, NO_PROBLEM, type FormProblem } from "@/lib/auth/messages";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, isValidEmail } from "@/lib/auth/rules";
import { describePasskeyError, usePasskeyLogin } from "@/hooks/use-passkeys";
import { AuthShell } from "./auth-shell";
import { FormBanner } from "./banner";
import { GoogleSignIn } from "./google-sign-in";
import { PasswordField, TextField } from "./fields";
import { PasswordReset } from "./password-reset";

type View = "signIn" | "register" | "forgot";

const RESET_DONE_NOTICE = "Password updated. Sign in with your new password.";

/**
 * Sign in, create account and password reset, email and password only.
 *
 * It does not navigate after success. useLogin and useRegister write the user into the session
 * query, and AuthGate then swaps this screen for the signed-in view. The layout is one screen high
 * (min-h-dvh, content centred) so nothing needs to scroll on a normal phone.
 *
 * "Continue with Google" sits under the form. It needs NEXT_PUBLIC_GOOGLE_CLIENT_ID and does not
 * work on a preview address until that web origin is registered with Google.
 */
export function AuthScreen() {
  const [view, setView] = useState<View>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<FormProblem>(NO_PROBLEM);
  const [notice, setNotice] = useState<string | null>(null);

  const login = useLogin();
  const register = useRegister();
  const google = useGoogleLogin();
  const passkey = usePasskeyLogin();
  const pending = login.isPending || register.isPending || google.isPending || passkey.isPending;
  const isRegister = view === "register";

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Focus the email field on a computer. Not on a phone: the keyboard would open at once and
  // cover half of the screen before the person has even seen it.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      emailRef.current?.focus();
    }
  }, []);

  function clearMessages() {
    setProblem((current) => (current === NO_PROBLEM ? current : NO_PROBLEM));
    setNotice(null);
  }

  function switchView(next: View) {
    setView(next);
    setProblem(NO_PROBLEM);
    setNotice(null);
    setPassword("");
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
      setNotice(null);
      (emailMessage !== null ? emailRef : passwordRef).current?.focus();
      return;
    }

    clearMessages();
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

  if (view === "forgot") {
    return (
      <AuthShell actionLabel="Sign in" onAction={() => switchView("signIn")} showLegal={false}>
        <PasswordReset
          initialEmail={email}
          onBack={(backEmail) => {
            setEmail(backEmail);
            switchView("signIn");
          }}
          onDone={(doneEmail) => {
            setEmail(doneEmail);
            setView("signIn");
            setPassword("");
            setProblem(NO_PROBLEM);
            setNotice(RESET_DONE_NOTICE);
          }}
        />
      </AuthShell>
    );
  }

  const submitLabel = pending ? (isRegister ? "Creating account" : "Signing in") : isRegister ? "Create account" : "Sign in";

  return (
    <AuthShell
      actionLabel={isRegister ? "Sign in" : "Create account"}
      onAction={() => switchView(isRegister ? "signIn" : "register")}
      actionDisabled={pending}
    >
      <h1 className="mb-6 text-[28px] leading-tight font-semibold tracking-tight">{isRegister ? "Create your account" : "Sign in"}</h1>

      {problem.banner !== null && <FormBanner tone="error">{problem.banner}</FormBanner>}
      {notice !== null && problem.banner === null && <FormBanner tone="info">{notice}</FormBanner>}

      <form noValidate onSubmit={handleSubmit}>
        <TextField
          ref={emailRef}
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
          invalid={problem.flagFields}
          disabled={pending}
        />

        <PasswordField
          key={view}
          ref={passwordRef}
          autoComplete={isRegister ? "new-password" : "current-password"}
          placeholder={isRegister ? `At least ${MIN_PASSWORD_LENGTH} characters` : "Password"}
          maxLength={MAX_PASSWORD_LENGTH}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearMessages();
          }}
          error={problem.password}
          invalid={problem.flagFields}
          disabled={pending}
        />

        <div className="mb-3 flex h-5 justify-end">
          {!isRegister && (
            <button
              type="button"
              onClick={() => switchView("forgot")}
              disabled={pending}
              className="text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none"
            >
              Forgot password?
            </button>
          )}
        </div>

        <Button type="submit" size="lg" disabled={pending} aria-busy={pending} className="h-12 w-full rounded-lg text-[15px] font-semibold">
          {pending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          {submitLabel}
        </Button>
      </form>

      {!isRegister && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={pending}
          aria-busy={passkey.isPending}
          className="mt-3 h-12 w-full rounded-lg text-[15px] font-semibold"
          onClick={() => {
            clearMessages();
            passkey.mutate(undefined, {
              onError: (error: unknown) => setProblem({ ...NO_PROBLEM, banner: describePasskeyError(error) }),
            });
          }}
        >
          {passkey.isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Fingerprint aria-hidden="true" className="size-4" />
          )}
          Sign in with Passkey
        </Button>
      )}

      <GoogleSignIn
        busy={google.isPending}
        disabled={login.isPending || register.isPending || passkey.isPending}
        onCredential={(idToken) => {
          if (pending) return;
          clearMessages();
          google.mutate(idToken, { onError: (error: unknown) => setProblem(describeAuthError(error)) });
        }}
      />
    </AuthShell>
  );
}
