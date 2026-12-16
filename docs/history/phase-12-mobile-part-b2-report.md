# LATEST PHASE: 12, mobile app part B2, Deploy, Git, ZIP (2026-12-16)

The owner has not uploaded B1 and will upload several steps together later. This ZIP contains A, B1 and B2.

## Built
Build screen: Deploy (not for mobile app builds), Git (GitHub only), ZIP (browser only), list of environment variables after deploy or push.

Changed: mobile-app/lib/buildApi.ts, app/build/[id].tsx, hooks/useGitRemote.ts, hooks/useVercelDeploy.ts, components/GitSheet.tsx, components/VercelSheet.tsx, components/VercelDeployPanel.tsx, docs. New: docs/history/phase-12-mobile-part-b1-report.md. No backend, web, SQL or package change.

## Tested
Syntax check only.

## NOT tested
Typecheck, bundle, phone, a real deploy, push or download. The project screen Deploy and Git use the changed files too, so check them as well.

## Open problems
B1 and B2 have not been through CI.

Next: upload, check CI and the step "Mobile typecheck".
