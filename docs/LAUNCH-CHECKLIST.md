# Launch checklist (rewritten 2026-12-30 to match the code)

Tick a box only when it is really done. Old versions of this file are in the Git history.

Important: there is no allowlist any more. `MODE_A_ENABLED=1` opens builds to EVERY signed-in person. Every build costs credits. `MODE_A_CHARGING` is no longer read.

## Emergency
1. `MODE_A_PAUSED=1` and redeploy: new builds and fixes stop, running builds stop at their next step and credits go back.
2. `MODE_A_ENABLED=0` and redeploy: builds disappear.

## 1. Code and database
- [ ] Neon: the Mode A tables exist (backend/manual-sql/2026-12-12_mode_a_all_in_one.sql).
- [ ] Neon: backend/manual-sql/2026-12-30_paddle.sql, one statement at a time, BEFORE deploying phase 25 or later.
- [ ] Neon: backend/manual-sql/2026-12-30_plan_change.sql, BEFORE deploying the code that uses it.
- [ ] Neon: backend/manual-sql/2026-12-31_passkeys.sql.
- [ ] CI green (look at ci-ok).

## 2. Test deployment with its own database, Paddle sandbox
Never put sandbox keys on the site real people use: a test card would give real credits.
- [ ] The Paddle API key has the subscription.write permission (needed for the Cancel plan button).
- [ ] Sandbox prices, API key, client token, default payment link /pay, notification URL /api/webhooks/paddle.
- [ ] Sign up and verify the email.
- [ ] Buy Starter. The plan and 300 credits appear.
- [ ] Make one website build. Open it, read a file, ask for one change, accept it, undo it.
- [ ] Download the ZIP and run `npm install` and `npm run build` on it (needs a computer).
- [ ] A failed build gives the credits back.
- [ ] Refund the payment in Paddle. The unused credits disappear.
- [ ] Cancel the subscription in Paddle. The plan returns to Free at the end.
- [ ] Pause drill: start a build, set MODE_A_PAUSED=1, redeploy, see it stop.

## 3. Before taking real money
- [ ] Paddle account and domain approved.
- [ ] Refund page wording decided (later payments are "case by case" today).
- [ ] Website and backend on Vercel Pro (Hobby is non-commercial only).
- [ ] Anthropic credit added. Caps set to what you can afford: MODE_A_DAILY_TOTAL_CAP_USD, MODE_A_DAILY_USER_CAP_USD.
- [ ] SENTRY_DSN set, with alerts on the tag mode_a_alert.
- [ ] Live Paddle keys, PADDLE_ENV=production (backend) and NEXT_PUBLIC_PADDLE_ENV=production (web).
- [ ] One real purchase and refund with your own card.

## Known gaps
No live preview of a build. Code safety checks only read text. Burst rate limits are per server. Limits and caps are guesses until measured. Partial refunds and plan changes are handled by hand.
