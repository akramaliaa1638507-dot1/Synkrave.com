# LATEST PHASE: 21 follow-up, review item R2-2 part 2, code screen (2026-12-16)

Part 1: CI #24 green.

## Built
When a run is refused with email_not_verified, web and mobile show a card: send code, enter it, confirm. Then the person presses Generate again. Still OFF until EMAIL_VERIFICATION_FROM is set.

New: web-frontend/lib/api/verify-email.ts, components/home/verify-email.tsx, mobile-app/components/VerifyEmail.tsx, docs/history/phase-21-r2-2a-report.md. Changed: web hooks/use-generation.ts, components/home/home-screen.tsx, mobile lib/generationController.ts, app/index.tsx, docs.

## Tested
Syntax check only.

## NOT tested
Screens in a browser or phone, a real code email, mobile typecheck.

## Open problems
To switch on: merge to main, then set EMAIL_VERIFICATION_FROM in the backend Vercel project to the switch-on date and redeploy. Then test with a new password account.

Next: upload, check CI.
