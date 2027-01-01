import type { FileMap } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { camelOf, fieldNames, plainLine } from "./web-names";

/**
 * Real sign-in and saved data for a site whose spec needs accounts (phase 29): Neon Postgres and
 * Better Auth. Synkrave writes every one of these files itself. The model never writes or edits the
 * code that decides who may read what.
 *
 * All records share one table, so no name from the spec ever becomes part of an SQL statement.
 * Nothing here was run through npm.
 */

export const ACCOUNT_ROUTE = "/my-account";

export const ACCOUNT_PATHS = [
  "lib/account-types.ts",
  "lib/auth-client.ts",
  "lib/server/db.ts",
  "lib/server/auth.ts",
  "app/api/auth/[...all]/route.ts",
  "app/api/records/route.ts",
  "app/my-account/page.tsx",
  "app/reset-password/page.tsx",
  "database/schema.sql",
  ".env.example",
] as const;

export function typesFileOf(spec: StoredBuildSpec): string {
  const types = spec.data_types.map((dataType) => {
    const names = fieldNames(dataType.fields.map((f) => f.name));
    return {
      id: camelOf(dataType.id),
      label: dataType.name,
      fields: dataType.fields.map((field, i) => ({ name: names[i], label: field.name, type: field.type })),
    };
  });
  return `export interface RecordType {
  id: string;
  label: string;
  fields: ReadonlyArray<{ name: string; label: string; type: string }>;
}

/** What a signed-in person can save. The server accepts nothing else. */
export const recordTypes: ReadonlyArray<RecordType> = ${JSON.stringify(types, null, 2)};
`;
}

const AUTH_CLIENT = `import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
`;

const DB = `import { Pool } from "pg";

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  return pool;
}
`;

const AUTH = `import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";
import { getPool } from "./db";

/** Sends through Resend. Does nothing, and says so in the log, until all three settings exist. */
async function sendEmail(to: string, subject: string, text: string) {
  const { RESEND_API_KEY, EMAIL_FROM, BETTER_AUTH_URL } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM || !BETTER_AUTH_URL) {
    console.error("Email not sent: set RESEND_API_KEY, EMAIL_FROM and BETTER_AUTH_URL.");
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to, subject, text }),
  });
  if (!response.ok) console.error("Email not sent, status " + response.status);
}

function create() {
  if (!process.env.BETTER_AUTH_SECRET) throw new Error("BETTER_AUTH_SECRET is not set.");
  // Confirmation is required only once email can really be sent, so nobody gets locked out.
  const canEmail = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.BETTER_AUTH_URL);
  return betterAuth({
    database: getPool(),
    secret: process.env.BETTER_AUTH_SECRET,
    // Links in emails are built from this address only, never from the request.
    baseURL: process.env.BETTER_AUTH_URL,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      revokeSessionsOnPasswordReset: true,
      requireEmailVerification: canEmail,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(user.email, "Reset your password", "Open this link to choose a new password: " + url);
      },
    },
    emailVerification: {
      sendOnSignUp: canEmail,
      sendOnSignIn: canEmail,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail(user.email, "Confirm your email", "Open this link to confirm your account: " + url);
      },
    },
    // The mobile app signs in with a token instead of a cookie.
    plugins: [bearer()],
  });
}

let auth: ReturnType<typeof create> | undefined;

/** Made on first use, so the site builds without any secrets. */
export function getAuth() {
  auth ??= create();
  return auth;
}
`;

const AUTH_ROUTE = `import { getAuth } from "@/lib/server/auth";

const handle = (request: Request) => getAuth().handler(request);

export { handle as GET, handle as POST };
`;

const RECORDS_ROUTE = `import { recordTypes } from "@/lib/account-types";
import { getAuth } from "@/lib/server/auth";
import { getPool } from "@/lib/server/db";

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** The signed-in person's id. Every query below is limited to it. */
async function userId(request: Request): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
}

/** Changes must come from this site's own pages. */
function sameSite(request: Request): boolean {
  // A token header cannot be added by another website without permission, unlike a cookie.
  if (request.headers.get("authorization")?.startsWith("Bearer ")) return true;
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).host === request.headers.get("host");
}

export async function GET(request: Request) {
  const id = await userId(request);
  if (id === null) return fail(401, "Sign in first.");
  const result = await getPool().query(
    "SELECT id, type, data FROM records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200",
    [id],
  );
  return Response.json({ records: result.rows });
}

export async function POST(request: Request) {
  if (!sameSite(request)) return fail(403, "Not allowed.");
  const id = await userId(request);
  if (id === null) return fail(401, "Sign in first.");
  const body = await request.json().catch(() => null);
  const type = recordTypes.find((item) => item.id === body?.type);
  if (type === undefined) return fail(400, "Unknown type.");
  const data: Record<string, string> = {};
  for (const field of type.fields) data[field.name] = String(body.data?.[field.name] ?? "").slice(0, 2000);
  const count = await getPool().query("SELECT count(*)::int AS n FROM records WHERE user_id = $1", [id]);
  if (count.rows[0].n >= 200) return fail(409, "You have reached the limit of 200 saved items.");
  await getPool().query("INSERT INTO records (user_id, type, data) VALUES ($1, $2, $3)", [id, type.id, JSON.stringify(data)]);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!sameSite(request)) return fail(403, "Not allowed.");
  const id = await userId(request);
  if (id === null) return fail(401, "Sign in first.");
  const record = new URL(request.url).searchParams.get("id") ?? "";
  await getPool().query("DELETE FROM records WHERE id::text = $1 AND user_id = $2", [record, id]);
  return Response.json({ ok: true });
}
`;

const PAGE = `"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { recordTypes, type RecordType } from "@/lib/account-types";
import { authClient } from "@/lib/auth-client";

interface Saved {
  id: string;
  type: string;
  data: Record<string, string>;
}

const input = "w-full rounded-lg border border-slate-300 px-3 py-2";
const button = "rounded-lg bg-primary px-4 py-2 font-medium text-white disabled:opacity-50";

export default function AccountPage() {
  const session = authClient.useSession();
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">My account</h1>
      {session.isPending ? <p>Loading</p> : session.data ? <Records email={session.data.user.email} /> : <SignIn />}
    </main>
  );
}

function SignIn() {
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    setBusy(true);
    setMessage("");
    const result = creating
      ? await authClient.signUp.email({ email, password, name: email.split("@")[0] ?? email, callbackURL: "/my-account" })
      : await authClient.signIn.email({ email, password });
    if (result.error) setMessage(result.error.message ?? "That did not work.");
    else if (creating && !result.data?.token) setMessage("Check your email to confirm your account, then sign in.");
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <input className={input} name="email" type="email" placeholder="Email" aria-label="Email" required />
      <input className={input} name="password" type="password" placeholder="Password (10 or more)" aria-label="Password" minLength={10} required />
      <button className={button} disabled={busy}>
        {creating ? "Create account" : "Sign in"}
      </button>
      <button type="button" className="text-sm underline" onClick={() => setCreating(!creating)}>
        {creating ? "I have an account" : "Create an account"}
      </button>
      {!creating && (
        <button
          type="button"
          className="text-sm underline"
          onClick={async (event) => {
            const email = String(new FormData(event.currentTarget.form ?? undefined).get("email") ?? "");
            if (email === "") return setMessage("Enter your email first.");
            const result = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
            setMessage(result.error ? "That did not work." : "If that account exists, an email is on its way.");
          }}
        >
          Forgot password?
        </button>
      )}
      <p role="status">{message}</p>
    </form>
  );
}

function Records({ email }: { email: string }) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    fetch("/api/records")
      .then(async (response) => {
        const body = await response.json();
        if (response.ok) setSaved(body.records);
        else setMessage(body.error);
      })
      .catch(() => setMessage("Could not load your data."));
  }, []);
  useEffect(load, [load]);

  const send = async (url: string, options: RequestInit) => {
    const response = await fetch(url, options).catch(() => null);
    setMessage(response?.ok ? "" : ((await response?.json().catch(() => null))?.error ?? "That did not work."));
    load();
  };

  const add = (type: RecordType) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    void send("/api/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: type.id, data }),
    }).then(() => form.reset());
  };

  return (
    <>
      <p>Signed in as {email}</p>
      <button className="self-start text-sm underline" onClick={() => void authClient.signOut()}>
        Sign out
      </button>
      <p role="status">{message}</p>
      {recordTypes.map((type) => (
        <section key={type.id} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{type.label}</h2>
          <form onSubmit={add(type)} className="flex flex-col gap-2">
            {type.fields.map((field) => (
              <input key={field.name} className={input} name={field.name} placeholder={field.label} aria-label={field.label} />
            ))}
            <button className={button}>Save</button>
          </form>
          {saved
            .filter((item) => item.type === type.id)
            .map((item) => (
              <div key={item.id} className="flex justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <span className="break-words">{type.fields.map((field) => item.data[field.name]).filter(Boolean).join(" · ")}</span>
                <button className="text-sm underline" onClick={() => void send("/api/records?id=" + encodeURIComponent(item.id), { method: "DELETE" })}>
                  Delete
                </button>
              </div>
            ))}
        </section>
      ))}
    </>
  );
}
`;

const RESET_PAGE = `"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export default function ResetPasswordPage() {
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const newPassword = String(new FormData(event.currentTarget).get("password"));
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) return setMessage("This link is not valid. Ask for a new one.");
    const result = await authClient.resetPassword({ newPassword, token });
    setMessage(result.error ? (result.error.message ?? "That did not work.") : "Password changed. You can sign in now.");
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input className="w-full rounded-lg border border-slate-300 px-3 py-2" name="password" type="password" placeholder="New password (10 or more)" aria-label="New password" minLength={10} required />
        <button className="rounded-lg bg-primary px-4 py-2 font-medium text-white">Save password</button>
      </form>
      <p role="status">{message}</p>
      <a className="underline" href="/my-account">Back to sign in</a>
    </main>
  );
}
`;

const SCHEMA = `-- Run once in your Neon database (SQL Editor). Safe to run twice.

CREATE TABLE IF NOT EXISTS "user" (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, "emailVerified" boolean NOT NULL, image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS session (
  id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS account (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz,
  scope text, password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  type text NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS records_user ON records (user_id, created_at);
`;

const ENV_EXAMPLE = `# Added by Vercel when you connect Neon (Storage tab).
DATABASE_URL=
# A long random text of your own, 32 characters or more. Keep it secret.
BETTER_AUTH_SECRET=
# For password reset emails. Your site's full address, a Resend API key, and a sender on your verified domain.
BETTER_AUTH_URL=
RESEND_API_KEY=
EMAIL_FROM=
`;

export function accountFiles(spec: StoredBuildSpec): FileMap {
  return {
    "lib/account-types.ts": typesFileOf(spec),
    "lib/auth-client.ts": AUTH_CLIENT,
    "lib/server/db.ts": DB,
    "lib/server/auth.ts": AUTH,
    "app/api/auth/[...all]/route.ts": AUTH_ROUTE,
    "app/api/records/route.ts": RECORDS_ROUTE,
    "app/my-account/page.tsx": PAGE,
    "app/reset-password/page.tsx": RESET_PAGE,
    "database/schema.sql": SCHEMA,
    ".env.example": ENV_EXAMPLE,
  };
}

export function accountReadme(appName: string): string {
  return `# ${plainLine(appName)}

Made with Synkrave. This site has real sign-in and saved data on the "My account" page (Neon Postgres).
The other pages show sample data.

## Put it online

1. In your Vercel project open Storage, add Neon and connect it. This sets DATABASE_URL.
2. In the Neon SQL Editor run the file database/schema.sql.
3. In Vercel add BETTER_AUTH_SECRET (a long random text of your own), then deploy again.

Password reset: create a Resend account, verify your domain, then set BETTER_AUTH_URL, RESEND_API_KEY and EMAIL_FROM.
With those three set, new accounts must also confirm their email address. Vercel's free plan is for non-commercial use only.
`;
}
