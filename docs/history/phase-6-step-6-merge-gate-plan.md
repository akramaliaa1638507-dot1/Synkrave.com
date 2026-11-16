# Phase 6, step 6: merge gate (PLAN ONLY, nothing was done)

Date: 2026-11-15. This step moves the whole of `next-migration` into `main` and affects production, so it is not started without the owner's explicit "yes, merge". This is the plan, so the day it happens it is short.

## Before the day
1. Phase 6 steps 3 to 5 are ticked, and step 4 (real generation test) is done. If the owner decides to go live without step 4, the first real generation will be the first test: write that decision here.
2. The newest code is committed on next-migration and the three CI runs (web-tests, mobile-tests, backend-tests) are green.
3. A fresh backup of the production database exists (Neon).

## The known problem
Phase 1 step 6 was postponed on 2026-11-13: `next-migration` is far behind `main`. Git will show conflicts if main changed files that next-migration also changed. Two ways, owner chooses:
- Option A (rebuild): make a new branch from main, copy the finished folders of next-migration into it, one commit. Cleanest history for main, but you lose the step-by-step history on the new branch (the old branch stays as a record).
- Option B (merge main into next-migration first): `git merge main` on next-migration, fix conflicts there, run CI, then merge into main. Keeps history, but conflicts must be solved by hand, and I cannot see them from here.
I recommend A if main has had no important changes since the branch began, and B if it has. The owner can answer that: "did anything go into main since 2026-11-12?"

## The day (with the owner)
1. Tell me A or B. I write the exact Termux commands, one block at a time.
2. After the merge, Vercel builds the three projects from main. Watch the three builds.
3. Do part E of the go-live checklist (step 5) on the live address.
4. If something is wrong: Vercel keeps the previous deployment. "Promote" the previous one to go back in one tap, and the database changes in manual-sql are only additions, so the old code still runs on the new database (check each file before the day: any file that renames or deletes a column breaks the rollback).

## Result of this step
Not started. Waiting for the owner.
