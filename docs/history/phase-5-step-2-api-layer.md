# Phase 5, step 2: mobile API layer

Phase 5, step 2: the mobile app's API layer now knows all 6 kinds and the new server routes.
Status: Delivered 2026-11-14. NOT run anywhere: no CI has seen this code. Mobile CI only type checks (no tests, no build).
Step 1 (plan and mockups) is done, the owner approved it. Step 3 (Home screen) came next, see docs/LATEST-STEP.md.

## What changed (mobile-app, all in lib and constants, plus one component)
- lib/api.ts: `BLUEPRINT_KINDS` and `BlueprintKind` now list website, automation, agent, app, website_app, web_platform. New types and methods, written from the web contracts in web-frontend/lib/api and the backend routes:
  - `api.startGeneration` and `api.generationStatus` (POST /api/generate/start, GET /api/generate/:id/status): background generation. `api.generate` (the old synchronous one) is still there and still used.
  - `api.detectKind` (POST /api/generate/detect-kind), constant `MIN_DETECT_CHARS` (12).
  - `api.readImages` (POST /api/generate/read-images), constants `MAX_PHOTOS` (3), type `PhotoPayload`.
  - `api.projects.estimateEdit`, `api.projects.previewEdit`, `api.projects.previewFix`, and `api.acceptEdit`, `api.rejectEdit` (POST /api/edit-proposals/:id/accept and /reject): the preview, then Accept or Reject flow. `projects.edit` and `projects.fix` (direct save) are still there and still used.
- constants/categoryCopy.ts: copy for app, website_app and web_platform (same words as the website).
- lib/blueprintSummary.ts: one-line summaries for the three new kinds.
- lib/kindChecks.ts: free local checks and stats for the three new kinds (same rules as the website).
- components/CategoryTabs.tsx: the kind tabs now wrap on two rows (three per row), because six do not fit in one row on a phone. This is the visible change on Home, as in the approved mockup.
- web-frontend/tests/kind-drift.test.ts and .github/workflows/web-tests.yml: the drift test now also compares the mobile kind list and the mobile copy keys with the backend, and web-tests starts when mobile-app/lib/api.ts or constants/categoryCopy.ts change. So web-tests also protects the mobile app from a forgotten kind.

## What does NOT change yet
No screen calls the new methods yet. The Home screen still generates in one request and shows no auto-detect, no photos. Chat edits still save at once, without a preview. Those are steps 3 and 4. So after uploading this step the app behaves as before, except for the tabs on two rows and three more kinds being selectable (their templates come from the server).

## Verified
- Read only. I compared the kind lists with a script (backend, website, mobile agree). NOT run: install, typecheck, any test, any build, the app.
- Most likely first CI problems: mobile-tests (typecheck) on a typing detail in lib/api.ts or lib/kindChecks.ts, or web-tests on the new drift checks.

## Risks
- With the three new kinds selectable, the result screen (outputWorkspace) has never been used with them on mobile. It reads blueprints loosely, so it should not crash, but it may show little for an app, website_app or web_platform blueprint. That is what steps 3 and 4 will check.

## Owner steps
1. Upload the ZIP with `repo-update`. No lockfile is involved.
2. Check mobile-tests and web-tests. If red, send the log: I name the file first, then you send that file.
3. Open the mobile web preview on Vercel: Home should show the kind tabs on two rows. Tell me if it looks wrong.
