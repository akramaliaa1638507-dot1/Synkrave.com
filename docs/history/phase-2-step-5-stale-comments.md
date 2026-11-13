# Phase 2, step 5: stale comments and body-parser override

Phase 2, step 5: update stale Express 4 comments and guarantee the body-parser fix.
Status: Done (owner committed 2026-11-13, commit 3ea03c9 on next-migration). backend-tests #119 green (1m 51s), seen in a screenshot. The installed body-parser version was not read yet (owner to run `npm ls body-parser` in backend).

## What changed
- backend/package.json: new `"overrides": { "body-parser": "^2.4.0" }`. Reason: CVE-2026-111181 is fixed in
  body-parser 2.4.0. Express 5 uses body-parser 2.x, and which 2.x npm picks depends on the Express release.
  The /api/inngest route still accepts compressed bodies, so it needs the fixed version.
- backend/src/app.ts: comment only. Now names body-parser 2.x and 2.4.0, and the publish date is 22 Oct 2026
  (the old comment said 28 Oct, sources say 22 Oct). No code line changed.
- backend/src/lib/http.ts: comment only (asyncHandler). Code unchanged.
- docs/PROJECT-BRIEF.md: "Express 4 API" is now "Express 5 API".
- docs/ROADMAP.md, docs/history/phase-2-step-1-express5-versions.md (new), this file.

## Verified
- package.json is valid JSON. The two .ts edits are comments only, checked by reading.
- NOT run: npm install, typecheck, tests (no node_modules, no network).
- The CVE facts (fixed in 2.4.0 and 1.20.9) were read from several web sources, not from the advisory page itself.
