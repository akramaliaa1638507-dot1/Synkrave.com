# Synkrave review, rounds 1 and 2 (2026-12-12)

Asked for by the owner: look through the whole project for mistakes, gaps and problems before launch.

## How honest this is
This is a **first pass**, mostly of the backend, which is where money, sign-in and secrets live. I read the code that matters most (app wiring, sign-in, sessions, cookies, origins, password hashing, Google sign-in, the payment webhook and plan logic, the credit wallet, secret storage, the cron route, which routes are public) and ran searches for risky patterns across the whole backend. I did **not** read every file (the backend has about 15,000 lines in src), and I did not run the live app. Section 6 lists what is not covered yet.

Every finding names the file it comes from. "Who" says who can fix it.

## 1. Summary

| ID | Priority | What | Who |
|---|---|---|---|
| M1 | Must before charging | Payments were never tested against a real Lemon Squeezy delivery | Owner + assistant |
| M2 | Must before public | Mode A never ran end to end with a real model; real cost unknown | Owner (credit) + assistant |
| M3 | Must before public | Privacy policy and Terms are older than Mode A | Assistant drafts, owner reviews |
| M4 | Must before charging | Vercel Hobby plan does not allow commercial use | Owner |
| M5 | Must before public | No written backup and restore plan | Owner + assistant |
| M6 | Must, check now | The secret scan of the old history was never read | Owner |
| M7 | Must before public | No alert rules in Sentry yet, no outside uptime check | Owner + assistant |
| S1 | Should | Localhost is trusted as a web address in production by default | Owner (one setting) |
| S2 | Should | Preview sites are trusted for cookie requests to production | Owner (later setting) |
| S3 | Should (before store release) | Mobile app keeps the sign-in token in plain storage | Assistant |
| S4 | Should | Nothing checks that every new route asks for sign-in | Assistant |
| S5 | Should | The web pages send no Content-Security-Policy | Assistant |
| S6 | Should | Yearly plans give 12 months of credits for 10 months of price | Owner decides |
| S7 | Should | Mobile app has no Mode A and no tests | Assistant |
| S8 | Should | The database object is typed as "any", so wrong column names are not caught | Assistant, later |
| S9 | Should | 9 Dependabot pull requests are open | Owner + assistant |
| L1 | Later | 45 lint warnings (`any`), Format and Unused code checks red | Assistant |
| L2 | Later | Developer scripts sit inside the backend src folder | Assistant |

## 2. Must fix

**M1. Payments never tested against Lemon Squeezy.** The top of `backend/src/routes/webhooks.ts` and of `backend/src/lib/billing-sync.ts` both say the code was not verified against a real delivery, because the store was still waiting for approval when it was written. I found no record in the docs that this was ever done. The logic itself looks careful (signature check, one transaction, no double grants). But "looks careful" is not "works". Needed: in Lemon Squeezy test mode, buy each plan with a test card and check that the plan and credits change; then cancel, let it renew, and refund. Also confirm the store is approved for real payments.

**M2. Mode A never ran with a real model.** All 697 tests use a fake model. The job cost cap ($1.50), the daily caps ($10 per person, $50 total) and every price are guesses until the phase 8 measurement. Needed: Anthropic credit, then one real build, one fix, one export, one deploy, with your own email only (this is already the setup on production).

**M3. Legal pages are older than the product.** `web-frontend/app/privacy/page.tsx` and `terms/page.tsx` are dated 28 October 2026. The privacy page does not mention Inngest (it runs the background jobs), does not say that prompts, specs and generated code files are stored, or for how long. The Terms mention "build" once. Needed: update both for Mode A (what is stored, who processes it, how long, who owns the generated code, what is not allowed, refunds for failed builds), then have a lawyer read them. I am not a lawyer.

**M4. Vercel Hobby plan.** The Vercel screen shows "Hobby", which is for non-commercial use. Taking payments needs Pro. Needed before charging anyone.

**M5. Backups.** The only mention of a backup in the docs is "a fresh Neon backup" for the merge day. There is no plan for how often, how long it is kept, or how to restore. Needed: check what your Neon plan keeps, and do one practice restore into a separate branch. I can write the steps down once you tell me the plan.

**M6. The history secret scan was never read.** The first CI run had a red "Secret scan of the history" job (gitleaks). It now sits as a report-only step inside the CI job "Secret scan". It may be a harmless false alarm, or it may name a key that was pushed once. Needed: open the last CI run, open "Secret scan", open the step "Old history (gitleaks, reports only)", and send me what it says. Any real key found there must be replaced at its provider, because it was public once. (The scan of the files as they are now is clean: 631 files.)

**M7. Alerts and uptime.** The alert code exists (phase 21), but the Sentry alert rules are steps for you in `LAUNCH-CHECKLIST.md`, stage 1, and are not confirmed. There is also no outside check that the site answers. Needed: the four Sentry rules, and a free uptime monitor on `https://synkrave.com/api/health/ready` that emails you.

## 3. Should fix

**S1. Localhost trusted in production.** `backend/src/lib/allowedOrigins.ts` trusts `localhost` as a web address by default (`ALLOW_LOCALHOST_ORIGINS`), and the server logs a warning about it at start. A page running on someone's own computer could then send requests that use a signed-in person's cookie. Low chance, easy fix: set `ALLOW_LOCALHOST_ORIGINS=false` in the production backend (`.env.example` already shows false). You do not develop on a computer, so nothing breaks.

**S2. Preview sites trusted.** The same file trusts every preview deployment of your team's projects named `synkrave-*` for cookie requests. A preview of a half-finished branch is not code you checked. Set `PREVIEW_ORIGINS=false` in production once you are done testing on previews. (Tell me when, so we keep the preview working until then.)

**S3. Mobile token storage.** `mobile-app/lib/session.tsx` saves the sign-in token with AsyncStorage, which is not encrypted. The phone's secure storage (expo-secure-store) is the right place. Not in the package list today. Do this inside the mobile work, before the app goes to a store.

**S4. No route inventory test.** By design every route asks for sign-in itself (`backend/src/routes/index.ts` says so: there is no global check). That works, but a future route that forgets it would be public and nothing would notice. Add one test that lists every route and fails unless the route answers 401 without sign-in or is on a short, written list of public routes. I can write it. It needs the CI database, so it cannot run in my sandbox.

**S5. No Content-Security-Policy.** `web-frontend/next.config.ts` sends nosniff, frame deny, referrer and permissions headers only. A CSP limits the damage if a script ever gets injected. The sign-in cookie is HttpOnly, which already helps, and the one place that writes raw HTML (a JSON block on the landing page) escapes `<`. Adding a CSP to Next.js takes care (scripts of Next, Sentry, Google sign-in), so do it as a small phase and test on a preview.

**S6. Yearly plans.** `backend/src/lib/billing-sync.ts` grants 12 months of credits for a yearly invoice, which is 10 months of price (`YEARLY_MULTIPLIER = 12`). Credits are valued at the monthly price, so a yearly customer gets about 20% more build value, and the real margin on Mode A for them is about 1.67x instead of 2x. Decide: accept it, or grant 10 months, or raise the yearly price.

**S7. Mobile.** No Mode A (see the parity list in the last chat: build screen, Builds list, API, hook) and no automated tests. Planned as the mobile part of phase 12.

**S8. `db` is typed as any.** `backend/src/db/client.ts` exports a lazy proxy typed `any`. This is why one wrong callback in `routes/build.ts` compiled until CI caught it. Wrong column names or missing fields in database code are not caught by the compiler. The 697 tests catch most of it. A later phase could type it properly.

**S9. Dependabot.** 9 pull requests are open. Merge a small group each week, one at a time, with CI green. Never merge them all at once.

## 4. Later

**L1.** 45 lint warnings (`no-explicit-any`) and the red advisory checks Format and Unused code. None of them stops anything.
**L2.** `backend/src/check-edit-flow.ts`, `check-kinds.ts` and `dev.ts` are developer scripts that sit inside `src`. Harmless (they are not mounted), but they belong in `scripts`.

## 5. Checked and good (so nobody re-checks them blindly)

- Passwords: scrypt with a built-in upgrade path (`lib/password.ts`). Session tokens are stored hashed (`lib/sessions.ts`).
- Cookie: HttpOnly, SameSite=Lax, Secure on https. Cookie requests that change something must come from a known origin (`middleware/auth.ts`, `lib/allowedOrigins.ts`). Credentials are never allowed together with the "any origin" fallback.
- Google sign-in checks audience, issuer and verified email (`routes/auth.ts`).
- The payment webhook compares the signature in constant time, stores every delivery, ignores repeats, and works in one transaction (`routes/webhooks.ts`). The cron route compares its secret in constant time.
- Saved GitHub and Bitbucket tokens are encrypted with AES-256-GCM and tied to the user (`lib/secret-box.ts`).
- The credit wallet takes row locks (`lib/tokenWallet.ts`). Compressed request bodies are refused (a known crash bug is closed, `app.ts`).
- The Google profile of the person is never trusted without the token check. No `eval`, no raw SQL strings, no secrets in log lines (searched).
- Mode A (this project's own work): kill switch, daily caps, hidden-character cleaning, code safety scan, alerts, 4 SQL tables checked on production.

## 6. Not reviewed yet (round 2 covered items 2 to 4 in part, see section 8)

1. Web screens and mobile screens in detail (wording, empty states, errors, small screens).
2. Account deletion end to end (what is removed, what is kept, what happens to a paid plan).
3. Email texts and sending setup (sender domain, SPF and DKIM, spam folder test).
4. Inngest functions outside Mode A, and what happens when Inngest or Anthropic is down.
5. Admin pages in the app.
6. Performance on a slow phone connection, and a real load test with sign-in.
7. A second pass of everything after the mobile Mode A work is built.

## 7. Suggested order
1. Now, owner, 10 minutes: **M6** (read the history scan), **S1** (one setting).
2. Anthropic credit, then **M2** (real build). Then **M1** (Lemon Squeezy test mode), **M4** (Vercel Pro), **M5**, **M7**.
3. Assistant, in parallel: **M3** (draft legal updates), **S4** (route test), mobile Mode A (**S3**, **S7**).
4. Round 2 of this review, then the launch stages in `LAUNCH-CHECKLIST.md`.

## 8. Round 2 (2026-12-12)

Covered: account deletion, sign-in linking, email sending, error pages and crash handling, Google token check. Read: `routes/auth.ts`, `lib/mailer.ts`, the foreign keys in `baseline.sql`, `app/` special pages, `mobile-app/package.json`.

| ID | Priority | What | Status |
|---|---|---|---|
| R2-1 | **High** | Pre-account takeover through Google sign-in | **Fixed in code**, waits for CI and merge |
| R2-2 | Should | Password sign-up does not verify the email | Open |
| R2-3 | Should (privacy) | Personal data stays after account deletion | Open |
| R2-4 | Should | Deletion is blocked while a paid plan is active | Open, ask the lawyer |
| R2-5 | Should | Mobile app has no crash reporting | Open |
| R2-6 | Later | Google token is checked with one web call per sign-in | Open |
| R2-7 | Owner task | Email sender domain setup | Open |

**R2-1. Pre-account takeover (High, fixed).** `/auth/register` makes the account and signs the person in without checking that the email is theirs (`routes/auth.ts`). `/auth/google` then joins Google to any existing account with the same email, and **kept the password that was already there**. So: a stranger registers `victim@gmail.com` with the stranger's own password. Later the real owner taps "Sign in with Google". The accounts are joined, the owner uses the account, may buy a plan and connect GitHub, and the stranger can still sign in with the password and see everything. The fix (`lib/google-link.ts`, used in `routes/auth.ts`): if the account's email was never proven (no earlier Google sign-in, no finished password reset), the password is removed and all sessions are ended before Google is joined. The real owner can set a new password with "Forgot password". Tested as a rule (3 tests). **Not tested through the route** (that needs the CI database), so watch the first CI run. Effect for honest users: someone who made a password account and later signs in with Google will lose the old password once, and uses Google or "Forgot password" after that.

**R2-2. No email check at sign-up.** Anyone can register with any email. With R2-1 fixed this no longer lets a stranger take an account over, but it allows fake and spam accounts, and a stranger can block a real person from signing up with a password (the real person gets "email already exists"; Google sign-in or "Forgot password" still works for them). Fix: send a short code at sign-up (the password reset code machinery can be reused) and confirm before paid features. A small phase.

**R2-3. Personal data after deletion.** Deleting an account removes every table that points to the user, including the new Mode A tables (checked in `baseline.sql`: all cascade). Left behind: (a) `webhook_events.payload`, the full payment events from Lemon Squeezy, which contain customer details, are not tied to the user and nothing ever deletes them; (b) `admin_audit_log` keeps emails and IP addresses of people an admin acted on; (c) `feedback.comment` stays, without the user link. Fix: clear payment event payloads on deletion and after a fixed time (for example 90 days), decide how long the audit log is kept, and say all of it in the privacy policy. The comment above the delete route in `routes/auth.ts` lists only the old tables and should be updated.

**R2-4. Deletion blocked on a paid plan.** `DELETE /auth/me` refuses while the plan is not free (409 `subscription_active`). The reason is good (deleting does not cancel the subscription, so the person would be charged). But some privacy laws expect deletion without delay. Ask the lawyer. A later improvement: a "cancel and delete" flow.

**R2-5. Mobile crash reporting.** `mobile-app` has an error screen (`components/ErrorBoundary.tsx`) but no Sentry, so crashes on people's phones are invisible to you. Add it with the mobile work.

**R2-6. Google token check.** `verifyGoogleIdToken` calls Google's tokeninfo page on every sign-in. It checks audience, issuer, expiry and verified email, so it is correct. Google describes that page as meant for debugging; at larger volume check the token locally with Google's public keys. Later.

**R2-7. Email.** Only two emails exist: the password reset code and the admin "balance is low" alert, sent through Resend (`lib/mailer.ts`). In production a missing key is an error, not silence (good). Owner: in Resend, check that the sender domain shows verified (SPF and DKIM), and send yourself a reset code to Gmail and Outlook and see whether it lands in spam.

**Checked and good in round 2:** error pages exist on the web (`error.tsx`, `global-error.tsx`, `not-found.tsx`); deletion asks for the password when the account has one; the Google check rejects tokens for another app, another issuer or an unverified email.

**Still not reviewed:** how the screens look and read on a phone (needs the app, not code), admin pages, a load test with sign-in, the Inngest functions outside Mode A in depth, and quality of the tests themselves.

2026-12-16: M3 drafted (legal pages cover builds). Still open: lawyer review, mobile copies older than web, R2-3 not described in the policy.
2026-12-16: S4 route inventory test added.
2026-12-16: R2-3 partly done (payment payloads emptied on deletion). Time limit, old rows, audit log still open.
2026-12-17: S3 built (secure token storage), not tested on a phone.
2026-12-17: R2-5 partly done (JavaScript errors only, off until a DSN is set).
