# LATEST PHASE: 32, passkey sign-in on the website (2026-12-31)

## Built
"Sign in with Passkey" on the web sign-in screen; add, list and remove passkeys on the Account page. SimpleWebAuthn on Synkrave's own sessions (the project does not use Better Auth). New tables passkeys and passkey_challenges. Adding a key asks for the current password. Password reset and a Google takeover of an unverified account remove all passkeys. One test file.

## Owner steps
Neon: run backend/manual-sql/2026-12-31_passkeys.sql, one statement at a time, BEFORE uploading. No new settings: the domain comes from the site address.

## Tested
Syntax parse only.

## NOT tested
CI, typecheck, tests, build, a real passkey. Package versions are new to this project; CI refreshes the lock files.

## Open problems
Website only; the mobile app needs associated domains first. A passkey made on a preview address works only there. No message popup component on the web, so errors show under the button.
