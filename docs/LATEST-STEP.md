# LATEST STEP (read this first)

Phase 6, step 2: cleanup. Delivered 2026-11-15. The project was already clean, so the step is small. Details: docs/history/phase-6-step-2-cleanup.md.
Status: NOT run anywhere. The one code change (web Home) is not typechecked or built here. web-tests will show it.
Earlier today: the owner committed the step 7 ZIP (commit 478f79b). web-tests #421 and mobile-tests #7 green. The owner chose TypeScript option 1: leave versions as they are (Phase 5 step 7 closed). Phase 6 step 1 (security review, docs only) was delivered in the previous ZIP and is not confirmed as committed.
Phase 5 step 8 is half done: CI green (done), phone test left (owner).
Next: Phase 6 step 3 (check the unverified items: helper chat, mic, edit by chat, Check and fix, Preview, Git push). Most of it needs the owner on a real phone or a real account, and Anthropic credit.
When the next step starts, this file moves into docs/history/ as `phase-6-step-2-notes.md`.

## What changed
- web-frontend/components/home/home-screen.tsx: the low-credits notice (already written, never shown) now appears under the title.
- web-frontend/.env.example: 4 variables explained, 1 note.
- docs only: the cleanup report, roadmap, index, step 7 decision.

## Owner steps
1. Upload the ZIP with `repo-update` (no lockfile). Check web-tests. If red, send the log: I name the file first, then you send that file.
2. To see the notice: on a paid account with 10 percent of credits or less left, or none left, the website Home should show a card "Your credits are running low" or "You're out of credits". On Free nothing appears.
3. Optional: the mobile phone test from Phase 5 step 8.
