# Phase 6, step 2: cleanup

Date: 2026-11-15. Method: scripts over the whole ZIP (backend, web-frontend, mobile-app, docs), plus reading. Nothing was run against a live server.

## Result in one line
The project is already clean. One real gap (a component never mounted) and one documentation gap (env variables) were fixed. Everything else is a list for the owner.

## Checked and clean
- Web diagnostics page: already gone. Only a comment in web-frontend/hooks/use-generation.ts mentions it.
- Test routes: none. The only special backend routes are /api/health and /api/health/ready (public, see the security review), /api/health/database (admin only) and the two cron routes (secret).
- Source files that nothing imports: backend 0, mobile-app 0, web-frontend 1 (see below).
- Leftovers: no TODO or FIXME in code (one match is a rule that detects them in blueprints), no console.log in web or mobile, no backup or temp files, no stray folders. The `.github` folder holds the three expected workflows.
- Images and icons: every file in web-frontend/public, mobile-app/public and mobile-app/assets is used somewhere.
- backend/manual-sql: 14 files with dates, needed for setting up a database by hand. Keep.

## Fixed in this step
1. web-frontend/components/home/low-credits-banner.tsx was written but never shown. It was the one unused file. The mobile app shows this notice on Home, the website did not. Now components/home/home-screen.tsx shows it under the title (`<LowCreditsBanner credits={user.credits} />`). It appears only on paid plans when the server says the credits are low (10 percent or less) or empty, and it links to Plans. Not run, not typechecked here. The types match (Credits comes from the same file the component imports).
2. web-frontend/.env.example listed 3 variables, but the code reads more. Added with a short explanation: BACKEND_URL, NEXT_PUBLIC_GOOGLE_CLIENT_ID, NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_SHOW_BETA_BADGE, and a note that NEXT_PUBLIC_VERCEL_ENV and NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA are filled by Vercel. Comments only, no behaviour change.

## Not changed on purpose (owner decides)
- Deploy hooks: the roadmap says only when the site is final. The site is not final, so I did not touch them. I also did not find a deploy-hook file in this ZIP. They live in the Vercel settings, which I cannot see.
- Mobile packages that nothing in the code imports directly: expo-crypto, expo-file-system, react-native-webview, zod-validation-error. Others on my list (expo-constants, expo-linking, expo-font, expo-status-bar, expo-system-ui, react-native-screens, react-native-worklets, react-native-web, react-dom and the polyfills) are needed by Expo or its router and must stay. Removing any package changes package.json, and the mobile CI cannot refresh the mobile lockfile (npm ci would fail until the lockfile is rewritten by hand). Small gain, real risk: not worth it now.
- backend/.env.example lists INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY. The Inngest library reads them by itself, so they look "unused" in my scan but are needed. DB_SSL_MODE is read in db/client.ts. Keep all three.
- Variables the backend code reads but .env.example does not list: ALLOW_E2E_DB, ALLOW_MIGRATE, RATE_LIMIT_IN_TESTS. They are for tests and one-off scripts, not for production. Not added.
- The old `frontend-tests` workflow on the branch (not in this ZIP) is handled at the merge gate, Phase 6 step 6.

## Verified
- Scripts over the ZIP. The web change is NOT typechecked, NOT built, NOT run (the web CI will show it).
