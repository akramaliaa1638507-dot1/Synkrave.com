# LATEST STEP (read this first)

Phase 5, step 7: TypeScript version alignment (mobile 6.0.3, backend and web 5.9.3). Analysis only. NO code was changed. The owner decides the direction.
Status: Analysed 2026-11-15. Steps 3 to 6 were delivered the same day and are not yet confirmed by CI.
Next: step 8 (verify: mobile CI green, test on a real phone). That step needs the owner: upload, CI results, a phone.
When the next step starts, this file moves into docs/history/ as `phase-5-step-7-typescript.md`.

## Where each part stands
- mobile-app: typescript ~6.0.3 (package.json). It extends expo/tsconfig.base. A mobile package-lock.json exists in the repo and the mobile CI runs `npm ci` with NO lockfile refresh step (on purpose, see the comment in .github/workflows/mobile-tests.yml).
- backend: typescript ~5.9.3. tsconfig has `moduleResolution: "node"`. Runs on Vercel (express, src/app.ts), so a TypeScript change can also affect the production build.
- web-frontend: typescript ~5.9.3. `next build` type checks, so a TypeScript change can also affect the production build.
- The three parts share no compiled code. The shared pieces are copies (kinds, blueprint-diff) kept in step by hand or by web-frontend/tests/kind-drift.test.ts. So different versions cause no direct break today.

## What I tested (sandbox has TypeScript 6.0.3 but none of the project packages)
- backend tsconfig under 6.0.3: fails at once with TS5107, "moduleResolution=node10 is deprecated". Moving backend to 6.0 needs a tsconfig change. Adding `ignoreDeprecations: "6.0"` is not possible while 5.9 is installed (5.9 only accepts "5.0"). The other way, switching to `node16` resolution, can change how packages with an `exports` map (drizzle, inngest, zod) resolve their types. I cannot test that here.
- web tsconfig under 6.0.3: no config error. The other errors in my run only come from missing packages in the sandbox, so they say nothing.
- Not tested, because I cannot: typescript-eslint support for 6.0 (backend lint), Next 16.4 type checking on 6.0, any new 6.0 type errors in backend or web code.

## Options
1. Leave it (my recommendation). Cost: none. Mobile stays on the version Expo pinned. Revisit when Expo or Next force a change, or in Phase 6.
2. Move backend and web up to ~6.0.3. Their CI refreshes the lockfile by itself, so package.json is enough there. Needs the backend tsconfig change above. Risks: a red backend or web build in production, typescript-eslint and Next support unknown, new 6.0 errors unknown. I would do it as its own step, one part at a time (web first), with the owner watching CI before the next part.
3. Move mobile down to ~5.9.3. Not recommended: Expo pinned 6.0, and the mobile lockfile has to be rewritten by hand because the mobile CI cannot refresh it.

## Needed from the owner
One answer: option 1, 2 or 3. Until then nothing changes.

## Verified
- Read only for package.json, tsconfig and CI files. The 6.0.3 config test above was run in the sandbox. No project code was changed in this step.
