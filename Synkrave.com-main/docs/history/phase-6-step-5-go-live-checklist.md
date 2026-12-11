# Phase 6, step 5: go-live checklist

Date: 2026-11-15. A list to tick, made from the code and the .env.example files. I cannot see your Vercel, Neon, Sentry, Inngest or Lemon Squeezy settings, so every line is "check" and not "done". R = required for production, O = optional.

## A. Backend (Vercel project of the backend). Settings, Environment Variables, Production
- [ ] R DATABASE_URL: the production Neon database, the pooled host. Not the test database.
- [ ] R ANTHROPIC_API_KEY (needed from step 4 on).
- [ ] R OTP_SECRET, GIT_TOKEN_SECRET, CRON_SECRET: each 32 or more random characters, all different. Changing GIT_TOKEN_SECRET later makes people reconnect Git and Vercel.
- [ ] R FRONTEND_URL = https://www.synkrave.com (or the exact address the site uses). With it set, the "any origin" fallback is off. (Security review finding 4.)
- [ ] R ALLOW_LOCALHOST_ORIGINS = false. (Finding 3.)
- [ ] R in production RESEND_API_KEY and EMAIL_FROM, with the sending domain verified in Resend (SPF and DKIM). Without them password reset emails cannot be sent.
- [ ] O GOOGLE_CLIENT_ID, and the same value as NEXT_PUBLIC_GOOGLE_CLIENT_ID in the web project. Without it the Google button is off.
- [ ] R for jobs: INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY from the Inngest dashboard, and the Inngest app pointed at the live backend URL. Remove INNGEST_DEV if it is set.
- [ ] O SENTRY_DSN (backend project) and SENTRY_TRACES_SAMPLE_RATE.
- [ ] Billing, when the Lemon Squeezy store is approved: LEMONSQUEEZY_STORE_SUBDOMAIN, LEMONSQUEEZY_WEBHOOK_SECRET and the variant ids of the plans you sell. A plan with no variant id answers 503 (checkout off). In Lemon Squeezy set the webhook URL to https://<backend>/api/webhooks/lemonsqueezy (check the exact path in backend/src/routes/webhooks.ts) with the same secret.
- [ ] TRUST_PROXY_HOPS: after the first real sign-in, read the ip_address of the new row in the sessions table. If it is not your own address, set 2. (Finding 1.)
- [ ] Vercel Firewall: rate-limit rules for sign-in, register, forgot-password, generate and checkout. (Finding 2.)
- [ ] DB_SSL_MODE must be empty. RATE_LIMIT_DISABLED must be empty.

## B. Website (Vercel project of web-frontend)
- [ ] BACKEND_URL if the backend address is not the default.
- [ ] NEXT_PUBLIC_SITE_URL = https://www.synkrave.com (links, share image).
- [ ] NEXT_PUBLIC_API_URL empty (the session cookie must belong to this site).
- [ ] NEXT_PUBLIC_SENTRY_DSN (a separate "synkrave-web" Sentry project) and SENTRY_AUTH_TOKEN (build only, Sensitive). Redeploy after setting them.
- [ ] NEXT_PUBLIC_SHOW_BETA_BADGE = false if you want the BETA badge hidden at launch.
- [ ] "Automatically expose System Environment Variables" is on.

## C. Mobile web (Vercel project of mobile-app)
- [ ] The rewrite in mobile-app/vercel.json points /api to the right backend (it does today: synkrave-backend-engine.vercel.app).
- [ ] EXPO_PUBLIC_GOOGLE_CLIENT_ID if Google sign-in is wanted there. EXPO_PUBLIC_SHOW_BETA_BADGE as on the website.

## D. Database (Neon production)
- [ ] The production database has all migrations: backend/manual-sql has 14 files plus baseline.sql, and the table schema_migrations shows which ran. Run any missing one before the first deploy.
- [ ] Backups on (Neon history window), and a second admin login method you trust.
- [ ] The first admin: set role = admin for your own user once (see how the admin was made before; the Admin panel row on Account appears only for admins).

## E. After the first live deploy (one pass, 15 minutes)
- [ ] /api/health answers ok and /api/health/ready answers ready.
- [ ] Register, sign out, sign in, forgot password (the email arrives), log out of all devices.
- [ ] Both cron jobs appear in Vercel (subscription-sweep 04:00, ai-balance-alert 05:00 UTC) and a manual run with the CRON_SECRET answers 200.
- [ ] Admin Stats opens and the AI balance card shows your amount.
- [ ] Terms and Privacy pages open. The privacy page mentions voice input and photo reading.
- [ ] Sentry receives one test error from the website and one from the backend (then delete the test).

## Not in my view
Neon access rules, Vercel team members, DNS records, domain email, Lemon Squeezy store status. Tell me what you see and I will check it against this list.
