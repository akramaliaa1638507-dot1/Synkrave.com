# LATEST PHASE: 21 follow-up, review item M3, legal pages (2026-12-16)

Phase 12 mobile: owner uploaded it, CI #19 green (the mobile typecheck step only reports, result not seen).

## Built
Privacy and Terms now cover project builds, in web and in mobile-app/public: what is stored, Inngest, AI processing, deletion, credits and refunds, generated code responsibility.

Changed: web-frontend/app/privacy/page.tsx, web-frontend/app/terms/page.tsx, mobile-app/public/privacy.html, mobile-app/public/terms.html, docs. New: docs/history/phase-12-mobile-part-b2-report.md.

## Tested
Text only. Facts taken from the code.

## NOT tested
Build, how the pages look. No lawyer has read this.

## Open problems
The mobile copies were already older than the web pages before this change (for example no photo reading text) and still are. Payment event payloads are kept after account deletion (R2-3) and the policy does not say so yet.

Next: owner reads the new text, then a lawyer.
