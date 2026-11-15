# Phase 6, step 1: security review (read only, no code changed)

Date: 2026-11-15. Scope: backend (auth, CORS, rate limits, secrets, webhook, uploads, provider tokens), web headers, mobile token storage. Method: I read the code and listed every route with a small script. Nothing was run against a live server, and no `npm audit` was possible (no network in my sandbox).

## What is good (checked in code)
- Every non-public route is behind requireAuth or requireRole. Admin routes and /health/database are covered by requireRole("admin") in routes/index.ts. The only public routes: /health, /health/ready, auth register, login, google, forgot-password, reset-password, billing plans, the Lemon Squeezy webhook, and the two cron routes.
- Cron routes need `Bearer CRON_SECRET`, compared with timingSafeEqual. Refused if the secret is not set.
- Webhook: HMAC-SHA256 over the raw body, timingSafeEqual. Each delivery is stored by the hash of its body, so a replay is ignored.
- Sessions: 32 random bytes, only the SHA-256 hash is stored. Cookie is HttpOnly, SameSite=Lax, Secure on https. Cookie requests that change something must come from a known origin (second lock).
- Passwords: scrypt (N=2^15, r=8, p=3). Reset codes: CSPRNG, only an HMAC is stored, attempt cap, short life. Forgot-password answers the same way whether the account exists or not.
- Git and Vercel tokens: AES-256-GCM with a random IV, key derived with HKDF from a server secret. A database dump alone cannot show them.
- Google sign-in: audience, issuer and verified email are checked.
- Photo reading: sign-in checked BEFORE the large body is read, strict schema, base64 pattern, size limit, the file's first bytes must match the declared type (JPG, PNG, WebP), paid plans only, 8 per hour per person.
- Provider calls: owner, repo and workspace names are validated with a strict pattern before they go into a URL, branch names are URL-encoded.
- Rate limits exist for sign-in (per IP and per email), generate, status, photo reading, edit preview, estimate, provider actions.
- Compressed request bodies are refused (inflate: false), and body-parser is forced to 2.4.0 or newer by "overrides".
- Sentry: sendDefaultPii off, cookies and authorization headers stripped.
- API answers carry nosniff, no-referrer and no-store.

## Findings (what to do)
| # | Severity | Finding | Action |
|---|----------|---------|--------|
| 1 | Check before go-live | `TRUST_PROXY_HOPS` defaults to 1, but the live site sits behind a second Vercel project that rewrites /api. If the number is too low, `req.ip` is a proxy address for everyone: all users share one sign-in IP limit (100 per 15 minutes) and session IPs are wrong. | After a sign-in on the live site, read the ip_address of the new row in the sessions table. If it is not your own address, raise TRUST_PROXY_HOPS to 2. |
| 2 | Check before go-live | Rate limits live in the memory of one function instance. Several instances run at once, so the limits slow abuse but are not exact. The code says the strong layer is the Vercel Firewall. | Add Vercel Firewall rate-limit rules for: /api/auth/login, /api/auth/register, /api/auth/forgot-password, /api/generate/*, /api/billing/checkout. I cannot see your firewall settings. |
| 3 | Set at go-live | `ALLOW_LOCALHOST_ORIGINS` is on by default, also in production (the server logs a warning at start). | Set ALLOW_LOCALHOST_ORIGINS=false in the production environment when local development no longer needs the live API. |
| 4 | Check before go-live | If both FRONTEND_URL and CORS_ORIGIN are unset, CORS answers any origin (without cookies). Cookies are never allowed in that case, so the risk is small, but it is a loose default. | Confirm CORS_ORIGIN (or FRONTEND_URL) is set in production. I cannot see your environment. |
| 5 | Medium, needs a decision | The web site sets X-Frame-Options, Referrer-Policy and Permissions-Policy, but no Content-Security-Policy. A CSP is the second wall if a script-injection bug ever appears. Adding one to a Next.js site with Sentry can break pages if it is wrong. | Own step, tested on a Vercel preview first. Start with Content-Security-Policy-Report-Only. Also confirm the live site answers with Strict-Transport-Security (Vercel normally adds it on its domains). |
| 6 | Medium, needs a decision | The native mobile app keeps the session token in AsyncStorage (not encrypted). On a rooted phone or from a device backup it can be read. SecureStore would fix it, but it is a new package (expo-secure-store) and the mobile lockfile cannot be refreshed by CI. | Decide later. Not urgent before the web launch. The web app uses the HttpOnly cookie, not this storage. |
| 7 | Low, accepted trade-off | Register answers 409 "An account with this email already exists", so someone can test whether an email is registered. Forgot-password is already generic. The sign-in rate limit slows it down. | Usually accepted for sign-up flows. Leave it unless you want the stricter flow. |
| 8 | Low | /api/health shows the short commit id. /api/health/ready is public and shows the database failure reason (for example "table_missing_run_migrations"). | Optional: show only "ok" or "degraded" to the public. Not urgent. |
| 9 | Info | The webhook has no timestamp check. Not needed: a replay is ignored because each event is stored by its body hash. | None. |

## Not reviewed (so nothing here is a "clean" result)
- Helper chat (free chatbot): prompt abuse and the daily limit logic.
- Session cookie details beyond the flags, mailer content, Inngest signing setup, deploy hooks, Neon access rules, Vercel project settings, DNS and email (SPF, DKIM).
- `npm audit` and Dependabot results (Dependabot only starts after the merge to main).
- The point the owner called "the PHP hacking news". It is not written in any document, and I do not know what it is. Tell me what it said and I will check whether it touches this project (the backend is Node, not PHP, so it may be about something that sits in front of it, like a plugin or a shared host).
- No live test: nothing was sent to a running server.

## Owner steps
1. Tell me the "PHP news" point (one sentence is enough).
2. Items 1 to 4 are settings in Vercel and the live site. I can write a short checklist for them in the go-live step.
3. Decide on items 5 and 6 later: they are separate steps, not part of this one.
