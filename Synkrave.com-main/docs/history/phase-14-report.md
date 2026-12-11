# LATEST PHASE (read this first): Phase 14

Status: delivered 2026-12-06. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No screen of the owner's apps was touched (rule 19).

Phase 14 was planned as "Expo generator plus preview". The preview needs the preview machine of phase 13 (needs Vercel Pro) and screens, both postponed, so this phase is the generator, and the website plus app wiring.

## Existing files touched (listed as the rules ask)
- `backend/src/codegen/generators/index.ts` (made in phase 11): registers the Expo generator.
- `backend/tests/db/build-start-route.test.ts` (made in phase 10): two new tests.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, every existing route and table, the web app, the Synkrave Mobile App, the migration files.

## Built (backend/src/codegen/generators/)
- `expo-names.ts`: Expo Router screens from the views. The first view (or one that looks like a home screen) is `app/index.tsx`, the others `app/<name>.tsx`. Built on the same route rules as the website generator, so one spec gives matching screens on the web and on the phone. A URL scheme from the app name.
- `expo-scaffold.ts`: the files Synkrave writes itself. package.json and app.json with the versions of the owner's own mobile app (Expo 57, React Native 0.86.3, Expo Router 57, async-storage 2.2.0), `.npmrc` with `legacy-peer-deps=true` (the owner's app needs it for npm install, so a generated app does too), metro config, tsconfig with the `@/` alias, README, the tab layout (first 5 screens get a tab, further screens are reachable by links), theme (brand colour from the spec), app info, data shapes, and two helper components `Screen` and `Button`. Typed routes are left off on purpose, so a link to a screen the model invents cannot break the type check.
- `expo-prompt.ts`: the fixed rules for the model. It describes the helper files (so they need not be sent each time), allows only react, react-native, expo-router, expo-status-bar, safe-area-context and async-storage, forbids HTML tags, className, browser APIs and network requests.
- `expo-plan.ts`: the groups the model writes, one call each: data, then the screens two per call. The home screen is told to link to the screens that have no tab. A clearly labelled DEMO sign-in screen is added when the spec asks for accounts.
- `expo-validate.ts`: checks for packages the project lacks, HTML tags, className, browser APIs, network requests, eval, a screen without a default export, a data file missing an export. Remote images and environment variables are warnings.
- `expo.ts`, `index.ts`: the generator for target `expo`. `/api/build/start` now works for an app spec, and for the phone half of a website plus app (pass `target`).
- Tests: `tests/lib/expo-generator.test.ts` (23).
- No database change, no SQL, no new env names.

## Tested
- RAN in the assistant's sandbox (stand-in for vitest, same zod and TypeScript compiler as the project): the 23 new tests and all earlier pure tests, 106 in total, all passed. They include: every TypeScript file Synkrave writes parses with the real TypeScript compiler (including with an app name full of quotes and line breaks), a hand-written realistic app (three screens and sample data) passes every check with zero problems, and each Expo check triggers on its own bad example.
- RAN: strict TypeScript check (TS 6.0.3) of every pure module, including these: no errors.

## NOT tested
- That Expo, Metro or `npm install` accept anything produced here. Nothing was installed or bundled (no npm, no network). In particular untested: that `expo-router` Tabs with `href: null` hides a screen as expected in SDK 57, that the helper components type-check against the real react-native types, and that the `@/` alias resolves in Metro. They follow the owner's own mobile app, but not one line was run.
- That the real model follows the rules (never called).
- The two new tests in `build-start-route.test.ts`: read only (they need express, drizzle, PGlite). CI is the first run. If CI fails, send me the file name first.
- Existing tests: not run here.

## Open problems
- Generated apps have never been bundled. Passing the checks here means "no known mistake", not "it runs".
- No preview: the person cannot see or run the app until phase 13 (preview machine, needs Vercel Pro) and the UI phases. The files can be read through the API.
- Expo Go only runs the SDK it was built for. Whether the owner's phone has the right Expo Go for SDK 57 was not checked.
- Data entered in the app is kept in memory or on the device only. There is no backend (decision 5, option A, still assumed).
- A Website plus App is two builds (one per target). Nothing yet keeps the two in sync after later edits.
- Cost per app is unknown (limits are placeholders). An app with 3 screens is about 3 model calls plus any repairs.
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses.

Phase 14 complete. Write next for phase 15.
