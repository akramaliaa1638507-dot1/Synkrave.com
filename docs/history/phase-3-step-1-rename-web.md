# Phase 3, step 1: rename web to web-frontend
Status: Delivered 2026-11-13 together with steps 3 and 4 in one ZIP (the owner asked to finish the whole phase first, then test).
What changed: all 169 files of `web/` moved to `web-frontend/`; web-tests.yml paths, working-directory and cache path; dependabot directory `/web-frontend`; web-frontend/README.md Vercel line; securityHeaders.ts comment.
No package-lock.json in the ZIP: CI creates web-frontend/package-lock.json. The Vercel project keeps the name `synkrave-web` (backend trusts preview URLs by project name).
