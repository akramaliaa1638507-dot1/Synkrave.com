# LATEST PHASE: 21 follow-up, review item R2-5, mobile error reporting (2026-12-17)

S3: CI #47 green, mobile typecheck clean.

## Built
JavaScript errors in the mobile app are sent to Sentry, only when EXPO_PUBLIC_SENTRY_DSN is set at build time. No new package.

New: mobile-app/lib/crashReport.ts, docs/history/phase-21-s3-report.md. Changed: mobile-app/app/_layout.tsx, public/privacy.html, .github/workflows/mobile-lockfile.yml, docs.

## Tested
Syntax check only.

## NOT tested
Typecheck, bundle, a real event in Sentry.

## Open problems
Native crashes are not caught and stacks are not mapped back to source. For that, @sentry/react-native is needed later. The DSN is not set.

Next: upload, check CI and the mobile typecheck step.
