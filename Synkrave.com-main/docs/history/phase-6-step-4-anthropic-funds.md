# Phase 6, step 4: Anthropic funds step (real generation test per kind)

Status: POSTPONED by the owner on 2026-11-15, because there is no Anthropic credit for now. Nothing was done in code. This file is the plan for the day credit is available, so the step can be done in one sitting.

## What is needed first
1. Credit on the Anthropic account (a small amount is enough for the checks below).
2. ANTHROPIC_API_KEY set in the backend Vercel project (Production) and the backend redeployed.
3. In the website: Admin, Usage stats, "AI balance (estimate)", enter the amount you loaded, so the card and the low-balance email start from the right number.
4. A paid test account (Starter or higher) for chat edit, Check and fix and photo reading. Free accounts cannot use those.

## Cheapest first check (no website needed)
`npm run check:edit -- --live` in backend runs 4 real edits against the model. Without `--live` it runs only the gates and costs nothing. `npm run check:kinds` checks the blueprint rules without the model. Both need ALLOW_E2E_DB=yes and a database, so only run them against a throw-away database, never production.

## Generation test, one per kind
Kinds: website, app, automation, agent, website_app, web_platform. On the website Home, for each kind type one sentence, press Generate, and look for: a blueprint that opens, a sensible summary, Check showing no errors, and a credit charge that matches the preview.
Then once, on one project: Chat edit (preview, Accept, check the new version), Reject another one, Check and fix (preview, Accept), and photo reading (attach one photo, Generate, check the text, Generate again).
Then on the phone (mobile web preview): the same four things, shorter.

## Expected failure to ignore
Without credit every one of these fails with a message from the model provider. That is the reason for the postponement.

## Result of this step
Not done. The roadmap line stays open until the owner has credit.
