# Phase 5, step 6: Account, plans, admin parity

Phase 5, step 6: parity check of Account, Plans and Admin between the mobile app and the website. One gap found and fixed.
Status: Delivered 2026-11-15. NOT run anywhere: no CI has seen this code. Mobile CI only type checks (no tests, no build). The sandbox has no node_modules, so the new screen code could not be typechecked. lib/api.ts and the controller files were typechecked alone with TypeScript 6.0.3: no errors except missing Node types for `process` (sandbox only).
Step 7 (TypeScript version alignment) came next, see docs/LATEST-STEP.md.

## What was compared (read only)
- Account: identity, current plan card, Upgrade or Manage plan, Admin panel row, Contact support, Send feedback, Terms, Privacy, Log out, Log out of all devices (tap twice), Danger zone with delete (blocked on a paid plan, with the same explanation). Same on both.
- Plans: plan cards, CURRENT tag, Upgrade through checkout, "billing not configured" message, the credits footnote. Same on both.
- Admin: users list with search, user detail (change plan, grant credits, role, disable, recent actions), feedback inbox (mark reviewed, archive), audit log with search, failed generations, usage stats. The screens and their wording match.

## The gap and the fix (mobile-app only)
- The website's Admin Stats screen has an "AI balance (estimate)" card and two extra lines for previews that were rejected or expired (their AI cost is ours). The mobile app had neither.
- lib/api.ts: new `AdminAiBalance` type, `api.admin.getAiBalance()` and `api.admin.addAiTopup()`, and the optional `discardedPreviews` field on `AdminStats` (missing on an older backend, so it is optional).
- components/AdminAiBalanceCard.tsx (new): same card as the website. It shows what is left, the bar, the days left, a warning colour when low (under $10 or under 7 days), and "Enter top-up" or "Enter a new top-up" with Save and Cancel. A failed load or save shows the server message.
- app/admin/stats.tsx: the card on top, and "Discarded previews, 30 days" and "Total AI cost, 30 days" under the AI cost lines.

## Differences from the website (on purpose)
- The AI balance card appears only when the usage numbers loaded. On the website it shows even if they failed. Small, left as is.
- Account and Admin keep their own mobile layout (modal for delete, rows for admin actions). Only content and rules were compared.
- Not compared in code: the backend. Whether `/api/admin/ai-balance` exists on the deployed backend is assumed from the website using it.

## Verified
- Read only for the screens. Syntax parse of the changed files: OK. lib/api.ts typechecked alone: OK.
- NOT run: install, full typecheck, app, tests, build.

## Owner steps
1. Upload the ZIP with `repo-update`. No lockfile is involved.
2. Check mobile-tests and web-tests. If red, send the log: I name the file first, then you send that file.
3. As admin on the mobile web preview: Account, Admin panel, Usage stats. The "AI balance (estimate)" card should be at the top. If the backend answers with an error, the card shows the message.
