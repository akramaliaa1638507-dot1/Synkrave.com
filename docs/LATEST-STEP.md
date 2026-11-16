# LATEST STEP (read this first)

Phase 6, steps 3 to 6 handled in one go on 2026-11-15, because the owner asked to finish the phase quickly and has no Anthropic credit for now. Index: docs/history/phase-6-final-checks.md.

- Step 3 (check the unverified items): done on the code side. Two new backend test files add checks that run BEFORE any model call: tests/db/helper-chat-route.test.ts and tests/db/edit-preview-route.test.ts. NOT run here (no packages in my sandbox). Live checks left: see the table in docs/history/phase-6-step-3-verify-unverified.md.
- Step 4 (Anthropic funds step): postponed by the owner (no credit). The plan for the day is in docs/history/phase-6-step-4-anthropic-funds.md.
- Step 5 (go-live checklist): written as a checklist for the owner to tick: docs/history/phase-6-step-5-go-live-checklist.md.
- Step 6 (merge gate): plan only, nothing done. It needs the owner's "yes, merge" and one answer (A or B): docs/history/phase-6-step-6-merge-gate-plan.md.

Status: the commit of steps 1 to 5 of Phase 6 is pending (steps 1 and 2 were delivered earlier and are not confirmed as committed). This ZIP contains all of them.
Open question for the owner: the "PHP hacking news" point (written nowhere), and for step 6: has anything important gone into `main` since 2026-11-12?

## Owner steps
1. Upload this ZIP with `repo-update` (no lockfile). It adds 2 backend test files, so backend-tests will run. If anything is red, send the log: I name the file first, then you send that file.
2. Tick the go-live checklist (step 5) when you are ready. Send me what you see for any line you are unsure about.
3. When there is Anthropic credit: step 4. When you decide to merge: step 6.
4. Optional, any time: the phone test from Phase 5 step 8.

## Verified
- Read the code of each Phase 6 item. Syntax parse of the two new tests. Nothing else changed in code.
- NOT run: the new tests, any live check.
