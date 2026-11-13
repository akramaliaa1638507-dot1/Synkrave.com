# LATEST STEP (read this first)

Phase 2, step 6: review of web and mobile dependencies (version health only).
Status: Delivered 2026-11-13. This step changes docs only. No package.json was touched.
Phase 2 is finished except the step 4 leftovers (see ROADMAP). Next: Phase 3 (folder rename).
When the next step starts, this file moves into docs/history/ as `phase-2-step-6-dependency-review.md`.

## How it was checked
- Read web/package.json, frontend/package.json and the lockfiles that were in the project ZIP (older than the ones on GitHub).
- Searched the web for the Expo SDK 57 upgrade notes.
- NOT possible here: `npm outdated`, `npm audit`, `expo-doctor` (no network, no node_modules). So there is no list of newer versions and no audit result.

## Findings
1. web: nothing wrong found. next 16.4.1, react 19.3.1, tailwind 4.3.3, typescript 5.9.3 in the ZIP lock. The ZIP lock has no vitest, because it is older than web step 4. The CI step that refreshes the web lockfile adds it. Nothing to do.
2. frontend (Expo SDK 57): package.json says `expo ~57.0.7`. Expo's own upgrade notes say to avoid expo 57.0.8 and below (a Hermes memory problem with reanimated and worklets, fixed in 57.0.9). The ZIP lock resolves 57.0.27, so the installed version is safe, as long as the lock is not rebuilt from nothing. Later improvement: raise the minimum to `~57.0.9`. It was NOT done now, because mobile CI uses plain `npm ci` and a package.json change without a new lockfile would make it fail.
3. frontend: `babel-plugin-react-compiler` is pinned to a beta from January 2025 and `reactCompiler: true` is on in app.json. CI only typechecks, so nothing proves the app builds with it. Check in Phase 5 with a real `expo export` and `npx expo-doctor`.
4. frontend: almost all packages (even expo, react, react-native) sit under devDependencies. It works for the Vercel web build. Leave it, but keep it in mind for Phase 5 (EAS build).
5. Mobile CI is typecheck only: no audit, no build. Mobile health is mostly unverified. Add a build check and expo-doctor in Phase 5.
6. zod is on 3.x in backend and frontend. Left alone on purpose, a major upgrade is its own step.
7. Dependabot: version updates for frontend are off on purpose (Expo versions must match the SDK). Correct as it is.

## Still open
- Owner: run `npm ls body-parser` in backend and read the version (must be 2.4.0 or newer).
- Step 4 leftovers: generate, edit preview, Lemon Squeezy webhook, Inngest sync. Before Phase 6.
- Phase 1 step 6 (rebuild next-migration from main) is postponed to the Phase 6 merge gate.
- Delete `.github/workflows/frontend-tests.yml` on GitHub if still there.
