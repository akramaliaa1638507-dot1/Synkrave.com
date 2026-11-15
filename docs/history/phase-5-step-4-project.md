# Phase 5, step 4: mobile Project screen

Phase 5, step 4: the mobile Project screen has tabs, and chat edits now show a preview with Accept and Reject.
Status: Delivered 2026-11-15. NOT run anywhere: no CI has seen this code. Mobile CI only type checks (no tests, no build). The sandbox has no node_modules, so the screens could not be typechecked. The controller files (editController, generationController, blueprintDiff) plus api.ts were typechecked alone with TypeScript 6.0.3: no errors except missing Node types for `process` in api.ts and cookieSession.ts, which only come from the sandbox.
Step 5 (Check and Fix preview, Git push, Vercel preview) came next, see docs/LATEST-STEP.md.

## What changed (mobile-app only)
- lib/blueprintDiff.ts (new): a copy of web-frontend/lib/blueprint-diff.ts (the "+ added, - removed, ~ changed" lines). Keep the two in step.
- lib/editController.ts: new `ask`, `accept`, `reject`, `runAgain` and a `turns` list in the state. A chat edit is now two steps like the website: the AI makes a preview (nothing saved, no credits), then Accept saves it and takes the credits, or Reject drops it. Turn statuses: pending, preview, saving, saved, rejected, unchanged, stale, expired, error. Only one turn may wait for Accept or Reject. The old `edit` (saves at once) and `fix` (saves at once) are kept: `fix` moves to a preview in step 5. Both now refuse to run while a preview waits. I ran the logic in a small Node script with stubs: preview, blocked while waiting, accept, reject, stale (409), expired then run again, network error on accept returns to preview with a notice, unchanged. All 7 cases behaved as expected.
- hooks/useProjectEdit.ts: exposes the four new methods.
- hooks/useEditEstimate.ts (new): "Uses up to N credits if you accept" under the box, asked 0.7 s after typing stops. Free, no AI. A failure shows nothing.
- components/EditChat.tsx (new): question bubbles, the preview card (summary, changes list, price, Reject and Accept and save), the stale, expired and error states, and the box.
- components/EditPanel.tsx: the old text box and "Apply change" button are gone. It now takes `view`: "all" (Home, as before), or "chat", "check", "history" (one part for each project tab). New props `onAsk`, `onAccept`, `onReject`, `onRunAgain` replace `onSubmit`. The Fix with AI button is off while a preview waits.
- components/ProjectTabs.tsx (new): Blueprint, Chat, Check, History. A dot on Chat means a preview waits.
- app/project/[id].tsx: tabs, and a small row with the kind and version (v3). The Preview, Git and ZIP buttons stay in the top row.
- app/index.tsx: only the EditPanel props changed.

## Differences from the website (on purpose)
- Tabs are Blueprint, Chat, Check, History. The website also has Diagram and Details. On mobile the Blueprint tab shows the same blueprint view as before.
- The mockup had a "More" menu for Git, Preview and ZIP. I left those three as buttons in the top row because they already work. Moving them is a small change for later if you want it.
- The chat box is below the answers, not pinned to the bottom of the screen. Pinning needs keyboard handling that I cannot test here.
- The chat is kept in memory only. Leaving the screen clears it (History keeps the saved ones).
- Check and Fix saved at once in this step. Its preview came in step 5.

## Verified
- Read only for the screens. Syntax parse of every changed file: OK. Controllers typechecked alone: OK (see above). Edit controller logic run with stubs: 7 cases OK.
- NOT run: install, full typecheck, app, tests, build, any real edit. Most likely first CI problem: a typing detail in components/EditChat.tsx, components/EditPanel.tsx or app/project/[id].tsx.

## Owner steps
1. Upload the ZIP with `repo-update`. No lockfile is involved.
2. Check mobile-tests and web-tests. If red, send the log: I name the file first, then you send that file.
3. On the mobile web preview: open a project, tap Chat, ask for a change. You should see a preview card with Reject and Accept and save. Without Anthropic credit the preview itself will fail (expected).
