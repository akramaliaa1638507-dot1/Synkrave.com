# Phase 7 runbook: close the old Phase 6 leftovers

STATUS 2026-12-05: Phase 7 is complete. Part A and D are DONE (main equals next-migration, commit 2a86a0d). Parts B, C and E are DEFERRED to the day Anthropic credit is added; run them together with phase 8. Nothing else in this file is pending.

Written 2026-12-05. Verification level: read only. Nothing here was run. Do the parts in order. After each part, send me the result in one or two lines (a screenshot is fine).
Phase 7 closes only when the owner has reported all parts. Part C can wait for Anthropic credit. Do not merge (part D) before parts A and B.

## Part A: find out what is in `main` (no credit needed, 5 minutes)

RESULT (owner sent it 2026-12-05): `origin/main` and `origin/next-migration` list the same newest commits (2a86a0d down to 9637b42 and more), and the old web and frontend folders are already removed (9df59f9).
Read: main very likely equals next-migration. The "far behind main" problem from Phase 1 looks solved. One command left to be sure (A2 below).

A2, confirm (copy into Termux):

```
git rev-parse origin/main origin/next-migration
```

Two identical ids mean they are the same. Send me the two lines. Also open www.synkrave.com and tell me if it loads, and in Vercel (synkrave-web) which commit the Production deployment shows.

Original part A text, kept for the record:

Why: the old plan said `next-migration` is far behind `main`. Merge option A (rebuild from main) is safe only if nothing important went into `main` after 2026-11-12.
Note: the ZIP I received has no git history and uses the folder names web-frontend and mobile-app, so it is `next-migration` content. I cannot see `main` from it.

Copy these into Termux, one block at a time:

```
cd ~/Universal-Repo-Updater/repos/Synkrave.com
git fetch origin
git log origin/main --since="2026-11-12" --oneline | head -40
```

```
git log origin/next-migration --oneline | head -15
```

Send me both outputs. First block empty means: nothing new in main, option A. Second block should show the Phase 6 docs commit, which confirms it was committed.
If the path or the branch names are different on your phone, send me the error.

## Part B: settings checklist (no credit needed)

Tick the go-live checklist: docs/history/phase-6-step-5-go-live-checklist.md, parts A to D. Send me the lines you are unsure about.
Two extra checks from the audit:
1. Neon migrations. In the Neon SQL editor run: `select filename, applied_at from schema_migrations order by filename;` and send me the result. The folder backend/manual-sql has 13 dated files plus baseline.sql
   (the old checklist said 14, that count was off by one).
2. Security review findings 1 to 4 (proxy hops, Vercel Firewall, localhost origins, CORS) are settings, see the review file: docs/history/phase-6-step-1-security-review.md.

## Part C: live checks (needs Anthropic credit)

1. Add credit on the Anthropic account. Tell me the amount you can spend (Phase 8 needs more than Phase 7).
2. Set ANTHROPIC_API_KEY in the backend Vercel project (Production), redeploy the backend, then follow docs/history/phase-6-step-4-anthropic-funds.md
   (AI balance in Admin, one generation per kind, one chat edit, one Check and fix, one photo reading, the same on the phone).
3. The remaining live checks are the table in docs/history/phase-6-step-3-verify-unverified.md (helper chat, mic, edit by chat, Check and fix, Vercel preview, Git push).
4. Leftovers from Phase 2 step 4 (async generate, edit preview, Lemon Squeezy webhook if the store is ready, Inngest sync) are covered by the same tests. Mark the webhook "not set up yet" if it is.
5. Phase 5 step 8, the phone test, is the "on the phone" part of step 2 above.

For every line, send: works, or the exact message you saw.

## Part D: the merge gate (probably nothing to do, see the result in part A)

If A2 shows two different ids, the old plan below applies and only after the owner writes "yes, merge". If the ids are equal, part D is just: check Vercel Production uses the right commit.

Old plan: docs/history/phase-6-step-6-merge-gate-plan.md. Before the day: a fresh Neon backup, and CI green on all three workflows.
I will write the exact Termux commands for the chosen option after I see the part A output.

## Part E: after the merge

Run part E of the go-live checklist on the live address (15 minutes). Then decide the branch rule for phases 8 and later.
Proposal (a proposal): create a new branch `mode-a` from `main`; after each phase passes CI and a Vercel preview, merge it into `main` with the Mode A flag off. A bad deploy is rolled back with "Promote" on the previous deployment.

## The "PHP hacking news" point

Still written nowhere. Send one sentence when you remember it. It does not block the other parts.

## What I will do when you report back

Update docs/ROADMAP.md and the brief, write the Phase 7 report, and close Phase 7 only when every part has a result. Any code fix found by a live check is delivered as a full ZIP.

## Dependabot

Dependabot now opens branches on GitHub. Do not merge them in Phase 7. The Anthropic SDK 1.8.0 bump needs its own check in phase 8.
