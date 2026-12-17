# LATEST PHASE: 21 follow-up, review item S3, phone token storage (2026-12-17)

PR 22 merged, all CI jobs green on main. Live Build shows the AI engine message (no AI balance). This work starts from the owner's fresh main ZIP.

## Built
On a phone the sign-in token is kept in expo-secure-store. An existing token is moved over, so no one is signed out. New package expo-secure-store; new workflow mobile-lockfile.yml; CI refreshes the mobile lock file before npm ci.

New: mobile-app/lib/secureStorage.ts, .github/workflows/mobile-lockfile.yml. Changed: mobile-app/lib/session.tsx, lib/authedFetch.ts, package.json, app.json, .github/workflows/ci.yml, docs.

## Tested
Syntax and JSON check only.

## NOT tested
Package install, bundle, phone (sign in, restart, sign out, update from the old version).

## Open problems
Needs a new app build; an old installed build does not get this.

Next: upload, check the mobile-lockfile run and CI.
