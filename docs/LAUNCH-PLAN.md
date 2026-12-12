# Synkrave launch and first 100 customers plan (phase 22)

Written 2026-12-11. Every number is marked **measured**, **from the code** or **guess**. Nothing in this file has been measured yet, because Mode A has not run for a real customer and the phase 8 cost run has not happened. The switches and steps for turning Mode A on are in `docs/LAUNCH-CHECKLIST.md`; this file is about customers and money.

## 1. Where we really stand (read this before planning a launch date)

The weakest points first, because they decide everything else:

1. **No live preview.** Phase 13 is postponed. The best-known tools in this space (Lovable, Bolt, v0, Replit's agent) all show the result running in the browser within minutes. A Synkrave customer today gets code, chat fixes, a ZIP, a GitHub push or a Vercel deploy, but has to deploy before they can see it. For a non-technical buyer, that is the difference between "wow" and "now what". `ROADMAP.md` itself says the product cannot launch before the UI phases are done. This plan respects your decision to postpone them, and it is written so the first stages work without a preview, but a public launch without one competes on its weakest feature.
2. **Nobody has used Mode A end to end.** The web screens were never opened in a browser, and no real charge has been made. The first 10 customers are therefore also the test team. Plan for that, do not hide it.
3. **We do not know what a build costs.** The job cap is $1.50 of model cost per build (**from the code**, a guess when it was set). Real builds may cost a fraction of that or hit it every time. Until phase 8 runs, every margin below is a model, not a fact.
4. **Failed builds are refunded in full, but we still pay the model.** This is fair to customers and dangerous for us: the failure rate is the single number most likely to turn a profit into a loss (section 5).
5. **Specs are free to the customer.** Making the short build spec costs us model money and is not charged. Rate limits and the daily caps bound it, but a person who makes many specs and never builds is pure cost.

None of these block stage 0 to 2 of the checklist. Points 1 and 3 should be fixed before stage 4 (everyone).

## 2. Positioning

**One line (draft):** Describe your website, app, AI agent or automation. Synkrave builds the real code, fixes it by chat, and puts it in your own GitHub or Vercel.

**What is actually different, from the code:**
- Four kinds of product from one place: websites, mobile apps (Expo), AI agents, automations. Most competitors focus on web apps.
- The customer owns the code from the first minute: ZIP, GitHub push, Vercel deploy. Agents and automations run on the customer's own accounts, not ours.
- Pay per real use: a build costs what it cost us times two, rounded up, and a failed build costs nothing.
- Blueprints (Mode B) are still there for people who want a plan before code.

**What not to claim:** "see it live instantly" (no preview), "production ready" (not proven), any speed or success numbers (not measured).

**Who it is for first (guess, change it if you know your audience better):** freelancers and small agencies who build simple sites, landing pages and small internal tools for clients, and who already use GitHub or Vercel. They can judge code, forgive rough edges, deploy without help, and they pay for saved hours. Non-technical founders come later, once the preview exists.

## 3. The offer for the first 100

Goal: 100 **paying** customers (not sign-ups), the first 20 hand-held.

- **Founding members (first 20):** invite only (add their emails to `MODE_A_ALLOWLIST`). Give each a one-time credit grant through the admin page (`POST /admin/users/:id/credits`, audited) in exchange for a 20 minute call after their first build and permission to quote them. Suggested grant: 300 credits (**guess**: about three worst-case builds on Starter pricing).
- **Customers 21 to 100:** normal plans. Keep the 2x margin. Do not discount until section 5's numbers exist; a discount on an unknown cost can mean paying people to use the product.
- **No lifetime deals.** Every build costs real model money forever; a lifetime deal sells that at a fixed price.

### What a build costs a customer (from the code, worst case)
A credit is worth the plan's monthly price divided by its monthly credits. The worst-case build ($1.50 model cost, the cap) is charged $3.00:

| Plan | Price / month | Credits | Value of 1 credit | Worst-case build | Worst-case builds per month |
|---|---|---|---|---|---|
| Starter | $9 | 300 | $0.030 | 100 credits | 3 |
| Pro | $29 | 1,200 | $0.024 | 125 credits | 9 |
| Elite | $79 | 4,000 | $0.020 | 152 credits | 26 |

Read that honestly: **if real builds cost close to the cap, Starter buys three builds a month.** That may feel thin next to competitors. If phase 8 shows builds usually cost a third of the cap, it becomes about nine. This is the strongest reason to run phase 8 before stage 4.

## 4. Channels, in order of effort and fit

1. **Your own network (customers 1 to 20).** Direct messages to freelancers, agency owners and developers you know. Personal, one at a time, with the founding offer. Expect most of the first 20 here.
2. **Build in public on X and LinkedIn.** One short post per finished customer build (with permission): the prompt, a screenshot of the deployed result, what broke and how chat fixed it. Honest failures included; they build trust and show the fix loop.
3. **Short screen recordings (YouTube Shorts, TikTok, Reels).** Prompt in, GitHub repo and deployed site out, in under 60 seconds. Without a preview, record through to the Vercel deploy.
4. **Communities where builders already ask for this:** Indie Hackers, relevant subreddits, freelancer and no-code groups. Answer questions, share a build only where the rules allow it. Never mass-post.
5. **Template pages for search.** Mode B already has templates; one public page per product type ("build a bakery website", "build a customer support agent") with a real example build. Slow, but free and lasting.
6. **Product Hunt: wait.** One launch per product; spend it after the preview exists, not before.

Language and market: choose one first (for example English for global freelancers, or Urdu and English for Pakistan). Splitting early halves every effort.

## 5. Money: when is a customer profitable?

All of this is a **model with guessed inputs**. Fill in real numbers as they arrive (section 7 gives the queries).

**Per customer per month (contribution):**
`plan price − payment fee − model cost of successful work − model cost of failed work − cost of specs`

- Model cost of successful work: at most half of the credits they spend (the 2x margin).
- Failed work: if a share **f** of builds fails at a similar cost, it adds `successful cost × f / (1 − f)`. Refunded, so earns nothing.
- Payment fee: check Lemon Squeezy's current fee; on a $9 plan a fixed part per payment matters (**not verified**, look it up).

**Example, Starter, all credits used on builds, 20% failure (guesses):** $9 in, about $4.50 model cost for successful builds, about $1.13 for failed ones, payment fee unknown (roughly $1 if it is about 5% plus 50 cents). Left: about **$2.40 (27%)** before fixed costs. A customer who uses only part of their credits leaves much more.

**The failure rate decides it.** With full refunds, margin on used credits is `2 × (1 − f)` times cost before fees: 1.6x at 20% failures, 1.0x (break even) at 50%.

**Yearly plans:** a year costs 10 months' price. If yearly customers receive 12 months of credits, their margin is about 1.67x, not 2x. Check how renewals grant credits before promoting yearly plans.

**Fixed costs** (Vercel Pro, Neon, Inngest, Sentry, domain, email): fill in your real bills. Break-even customers = fixed costs ÷ average contribution per customer.

## 6. Onboarding (the first 10 minutes decide it)

1. Sign up, then one screen: "What do you want to build?" with three example prompts per product type.
2. Spec shown before any charge, with the price range in credits (the pricing route already exists).
3. Build progress visible; on failure, a plain message and "your credits are back".
4. After a finished build: one clear next step, "Deploy to Vercel" or "Push to GitHub", not five options.
5. Email after the first build (manual at first): "How did it go? Reply to this email." Every reply is product research.

Founding members: book the 20 minute call when you grant their credits, not afterwards.

## 7. Metrics and how to read them

Weekly, from Neon (SQL editor) and Sentry. The queries below are read only. **They have not been run** (no database here); if one errors, send me the message.

What to watch, in order:
1. **Build success rate** (completed ÷ all builds). Target to discuss once measured; below about 70% (**guess**) stop growing and fix quality first.
2. **Average model cost per completed build**, against the $1.50 cap.
3. **Charged value vs model cost** per week (real margin).
4. **Activation:** of people who signed up, how many made a spec, and how many finished a build.
5. **Fixes per build** (high means first builds are weak).
6. **Export or deploy rate** (finished builds that leave Synkrave are the ones that delivered value).
7. Sentry alerts from phase 21 (`build_failed`, `build_stuck`, `daily_total_cap`).

```sql
-- 1-3. Builds per week: success, cost, charged value (credits valued at the plan price)
SELECT date_trunc('week', j.created_at) AS week,
       count(*) AS builds,
       count(*) FILTER (WHERE j.status = 'completed') AS completed,
       round(avg(j.cost_micro_usd) FILTER (WHERE j.status = 'completed') / 1e6, 3) AS avg_cost_usd_completed,
       round(sum(j.cost_micro_usd) / 1e6, 2) AS model_cost_usd,
       round(coalesce(sum(c.charged_credits * c.usd_per_credit), 0)::numeric, 2) AS charged_value_usd
FROM build_jobs j
LEFT JOIN build_charges c ON c.job_id = j.id AND c.kind = 'build'
WHERE j.created_at > now() - interval '8 weeks'
GROUP BY 1 ORDER BY 1;

-- Why builds fail (last 30 days)
SELECT error_code, count(*) FROM build_jobs
WHERE status = 'failed' AND created_at > now() - interval '30 days'
GROUP BY 1 ORDER BY 2 DESC;

-- 4. Activation of people who signed up in the last 30 days
SELECT count(*) AS signed_up,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM build_specs s WHERE s.user_id = u.id)) AS made_spec,
       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM build_jobs j WHERE j.user_id = u.id AND j.status = 'completed')) AS finished_build
FROM users u
WHERE u.created_at > now() - interval '30 days';

-- Fixes: model cost of chat fixes per week
SELECT date_trunc('week', created_at) AS week, count(*) AS fixes, round(sum(cost_micro_usd) / 1e6, 2) AS model_cost_usd
FROM build_edits WHERE created_at > now() - interval '8 weeks'
GROUP BY 1 ORDER BY 1;

-- Free specs: tokens used per week (unpaid cost; multiply by the model's price per million)
SELECT date_trunc('week', created_at) AS week, model, count(*) AS specs, sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens
FROM build_specs WHERE created_at > now() - interval '8 weeks'
GROUP BY 1, 2 ORDER BY 1, 2;

-- Who spent the most model money in the last 24 hours (abuse check)
SELECT user_id, count(*) AS builds, round(sum(cost_micro_usd) / 1e6, 2) AS model_cost_usd
FROM build_jobs WHERE created_at > now() - interval '24 hours'
GROUP BY 1 ORDER BY 3 DESC LIMIT 10;
```

## 8. Cost watch routine

- **Daily (2 minutes):** Anthropic console balance and spend; Sentry alerts; the "who spent most" query if anything looks odd.
- **Weekly (20 minutes):** the queries above, written into one line per week in a simple sheet: builds, success rate, average cost, model cost, charged value, new paying customers.
- **Always set:** a spend limit on the Anthropic key if the console offers one, and `MODE_A_DAILY_TOTAL_CAP_USD` at the amount you can afford to lose in one bad day.

## 9. If cost per customer is higher than planned

Triggers (**guesses**, adjust once you have a month of data):
- Average model cost per completed build above $1.00 (two thirds of the cap), or
- Charged value below 1.3x model cost for two weeks in a row, or
- Build success rate below 70%, or
- Free spec cost above 20% of build model cost.

Actions, cheapest first:
1. **Pause growth, not the product.** Stop inviting; existing customers keep working.
2. **Fix failures first.** Read the failure query; most money lost to failures usually comes from one or two causes. A failure fix raises margin without touching prices.
3. **Use a cheaper model for builds.** `MODE_A_MODEL_ID` switches the build model without code (backend env). Check quality on three real prompts before and after.
4. **Lower the per-build cap** (`MODE_A_JOB_COST_CAP_USD`). Builds that would cost more stop early and are refunded; fewer giant builds, more failures, so watch item 2.
5. **Tighten the daily caps** per person and in total.
6. **Change prices** (needs a phase): raise the margin above 2x, charge a small amount for specs, or give Starter fewer credits. Tell existing customers before, never after.
7. **Emergency:** `MODE_A_PAUSED=1`.

## 10. Timeline (by stage, not by date)

| Stage (LAUNCH-CHECKLIST.md) | Customers | Main goal | Leave the stage when |
|---|---|---|---|
| 0 and 1: you and testers | 0 | Mode A works once, alerts arrive | You made a real build, fix and deploy |
| 2: charging, testers | 0 | Charging is correct | One real charge and one refund checked |
| 3: founding members | 1 to 20 | Learn: what breaks, what they build | 2 weeks, success rate known, cost per build known |
| 3 continued: invited | 21 to 100 | First real revenue and margin | Section 5 numbers come from data, not guesses |
| 4: everyone | 100+ | Growth | Preview exists or you accept launching without it |

## 11. Assumptions in this plan (all guesses until measured)
Founding grant of 300 credits; failure rate of 20% in the example; success rate floor 70%; cost triggers in section 9; first audience (freelancers and small agencies); channel order; payment fee example. Replace each one as real numbers arrive, and write the date next to it.
