# LATEST PHASE: 25, Paddle checkout, webhook and refunds (2026-12-30)

## Built
POST /api/billing/checkout now creates a Paddle transaction and returns its payment link. New web page /pay opens it. POST /api/webhooks/paddle replaces the Lemon Squeezy webhook. An approved full refund or chargeback removes the unused credits, and a revoked grant never gets credits back. New column token_grants.revoked_at, new enum value "paddle". Tests rewritten.

Changed: backend (routes/billing.ts, routes/webhooks.ts, lib/billing-sync.ts, lib/tokenWallet.ts, codegen/charge-store.ts, config/env.ts, config/plans.ts, db/schema/index.ts, app.ts, .env.example, tests, manual-sql), web-frontend (app/pay, components/plans/pay-screen.tsx, .env.example), comments in mobile-app. Includes phases 23 and 24.

## Owner steps, in this order
1. Neon: run backend/manual-sql/2026-12-30_paddle.sql, one statement at a time, BEFORE uploading the code.
2. Paddle sandbox: create monthly and yearly prices for Starter, Pro, Elite; an API key (transaction write); a client token.
3. Paddle sandbox: default payment link https://<site>/pay. Notification URL https://<site>/api/webhooks/paddle with events subscription.*, transaction.completed, adjustment.created, adjustment.updated.
4. Vercel backend: PADDLE_ENV=sandbox, PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, the six PADDLE_*_PRICE_ID. Vercel web: NEXT_PUBLIC_PADDLE_CLIENT_TOKEN, NEXT_PUBLIC_PADDLE_ENV=sandbox. Redeploy.
Use a test deployment if real users are on production: a sandbox payment there would give real credits.

## Tested
Syntax parse of backend and web TypeScript (0 errors).

## NOT tested
Typecheck, tests, build, the SQL, any Paddle call.

## Open problems
A partial refund is only logged: adjust credits by hand. A refund does not cancel the subscription: cancel it in Paddle. A plan change still grants no credits until renewal. Field names follow Paddle's documented payloads and need one sandbox delivery to confirm.
