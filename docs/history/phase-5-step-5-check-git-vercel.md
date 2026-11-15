# Phase 5, step 5: Check and Fix preview, Git, Vercel

Phase 5, step 5: on mobile, "Fix with AI" is now a preview with Accept and Reject. Git push and Vercel preview were checked and need no change.
Status: Delivered 2026-11-15. NOT run anywhere: no CI has seen this code. Mobile CI only type checks (no tests, no build). The sandbox has no node_modules, so the screens could not be typechecked. editController.ts, generationController.ts, blueprintDiff.ts and api.ts were typechecked alone with TypeScript 6.0.3: no errors except missing Node types for `process` (sandbox only).
Step 6 (Account, plans, admin parity check) came next, see docs/LATEST-STEP.md.

## What changed (mobile-app only)
- lib/editController.ts: new `askFix(issueIds?)`. It uses the same turn machinery as chat edits (shared `startPreview`): a new turn "Check & fix: N issues" (the server says N), the AI proposes the fix, nothing is saved or charged until Accept. Accept and Reject are the same functions as for chat edits, and a saved fix shows "Blueprint fixed". A server answer "nothing to fix" becomes an "unchanged" turn (no charge). A stale or expired fix preview has "Run again", which asks for a new fix. The old `fix` (saves at once) is kept but nothing calls it any more.
- hooks/useProjectEdit.ts: exposes `askFix`.
- components/EditPanel.tsx: Fix with AI calls the preview and no longer runs the check again after it (the fix is not applied yet). New optional prop `onFixStarted`. The text now says you see the change first and pay only if you accept.
- app/project/[id].tsx: Fix with AI opens the Chat tab, where the preview card appears. app/index.tsx: passes `askFix`.

## Git push and Vercel preview
Read only, not changed. The mobile API layers (lib/gitApi.ts, lib/vercelApi.ts) have the same routes, validation rules and error handling as the website, and the sheets (GitSheet with connect, push, disconnect, GitHub and Bitbucket, workspace, visibility; VercelSheet with connect, deploy, status, open link) cover the same flows. The audit line "partly" in Phase 5 step 1 was written before I compared them. If something is missing when you try it on a phone, tell me what you see.

## Verified
- Fix preview logic run with stubs: preview and accept (label, credits, "fix" source), nothing to fix, stale then run again. All OK. The 7 chat edit cases from step 4 still pass.
- NOT run: install, full typecheck, app, tests, build, any real fix.

## Owner steps
1. Upload the ZIP with `repo-update`. No lockfile is involved.
2. Check mobile-tests and web-tests. If red, send the log: I name the file first, then you send that file.
3. On the mobile web preview: open a project with problems, Check tab, "Check blueprint", then "Fix with AI". The Chat tab should open with a preview card. Without Anthropic credit the preview fails (expected).
