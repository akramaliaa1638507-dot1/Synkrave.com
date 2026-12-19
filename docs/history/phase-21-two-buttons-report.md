# LATEST PHASE: tester gets both buttons (2026-12-17)

R2-5 and everything before it: merged to main, all CI green. M6 and S1 checked by the owner (the only gitleaks finding is a fake test value; ALLOW_LOCALHOST_ORIGINS is already false).

## Built
A Mode A tester now has "Build" (a whole project) and a second "Generate Blueprint" button on the home screen, in web and mobile. Other users see no change.

Changed: web-frontend/components/home/home-screen.tsx, mobile-app/app/index.tsx, mobile-app/components/promptWorkbench.tsx, docs. New: docs/history/phase-21-r2-5-report.md.

## Tested
Syntax check only.

## NOT tested
Screens in browser or phone, CI.

## Open problems
No Anthropic balance. The second button was not shown in a drawing first (small change).

Next: upload, check CI, test both buttons with the tester account.
