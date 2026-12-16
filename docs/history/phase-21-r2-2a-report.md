# LATEST PHASE: 21 follow-up, review item R2-2 part 1, email confirmation backend (2026-12-16)

R2-3: CI #23 green. The owner says password reset email reaches another address. He left the method to the assistant.

## Built
Two signed-in routes to send and check a 6-digit email code. New free accounts can be required to confirm before generating. OFF by default: env EMAIL_VERIFICATION_FROM (ISO date). DO NOT SET IT until the web and mobile screens exist. No SQL (users.email_verified_at and the code table already exist).

New: backend/src/lib/emailVerification.ts, src/routes/emailVerify.ts, tests/db/email-verify.test.ts, docs/history/phase-21-r2-3-report.md. Changed: routes/generate.ts, generateAsync.ts, index.ts, lib/mailer.ts, docs.

## Tested
Nothing run locally.

## NOT tested
Tests (CI), real email. The two routes have no behaviour test beyond the sign-in check.

## Open problems
Part 2: screens in web and mobile. The privacy policy needs no new item. Asking for a code retires a pending password reset code and shares its hourly limit.

Next: upload and check CI, then write next for the screens.
