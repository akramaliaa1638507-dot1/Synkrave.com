# LATEST STEP (read this first)

Phase 2, step 5: update stale Express 4 comments and guarantee the body-parser fix.
Status: Delivered 2026-11-13, waiting for the owner to commit and for CI.
Steps 2 and 3 needed no work (CI green, see docs/history/phase-2-step-1-express5-versions.md).
Step 4 is partly done (see ROADMAP). Step 6 comes next.
When the next step starts, this file moves into docs/history/ as `phase-2-step-5-stale-comments.md`.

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

## Owner steps
1. Upload the files in the manifest in one commit to next-migration.
2. CI refreshes backend/package-lock.json by itself, then runs tests and typecheck.
3. When green, check the version in the lockfile: in Termux, inside backend, run `npm ls body-parser`. It must show 2.4.0 or newer.
4. Later, before the final merge: test generate, edit preview, Lemon Squeezy webhook and Inngest sync (step 4 leftovers).
