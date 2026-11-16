# Synkrave Roadmap

Written 2026-11-12 after a read-only audit of the project ZIP (Synkrave_com-main__2_.zip).
Nothing was run or typechecked during the audit. Everything below was read from the code.

Work branch: `next-migration` (all phases). `main` is production and stays untouched until the merge gate at the end of Phase 6.

## Goal of THIS roadmap (Phases 0 to 6)

Make the current schema/blueprint system solid, modern and ready to grow.
Out of scope here: building real source code, sandbox build workers, agent or automation runtimes.
They are not planned in this roadmap. The owner decides what comes after Phase 6.

## Folder names (decided 2026-11-12)

| Today        | After Phase 3     | What it is                                   |
|--------------|-------------------|----------------------------------------------|
| `backend`    | `backend`         | Express API (Vercel, Inngest, Neon)          |
| `web`        | `web-frontend`    | Next.js website (synkrave.com)               |
| `frontend`   | `mobile-app`      | Expo / React Native app (kept, NOT deleted)  |

## Architecture decisions on the owner's module ideas (2026-11-12)

| Idea                    | Decision                                                                 |
|-------------------------|--------------------------------------------------------------------------|
| Database folder         | No. Stays inside `backend` (only the backend uses it).                   |
| Shared folder           | Yes. Phase 4 step 5 (spike first, fallback defined).                     |
| Schema engine           | Already exists in `backend/src/db/schema`. Moves into Shared with it.    |
| AI generation engine    | No separate folder. Stays in backend (lib/anthropic, kind-prompts).      |
| Templates               | Blueprint starter templates stay in `backend/src/config/template-data`.  |
| AI agents / automation engine | Not now. Today they are blueprints and docs only.                  |
| Website / mobile generation | Not separate folders. Each is a blueprint kind inside the backend.   |
| Code generation, build and deploy engines | Out of scope for this roadmap.                         |
| Testing infrastructure  | Not a folder. CI and tests inside each project (Phase 1).                |
| Monorepo                | No workspaces yet. Revisit only if the Shared spike needs them.          |

## Progress tracker (update after every step)

Status values: [Pending] [In progress] [Done]

| Phase | Name                                   | Steps | Done | Status        |
|-------|----------------------------------------|-------|------|---------------|
| 0     | Planning documents                     | 2     | 2    | [Done]        |
| 1     | Safety net (CI and security checks)    | 7     | 6    | [Done] (step 6 postponed to Phase 6) |
| 2     | Express 4 to Express 5 (backend)       | 6     | 5    | [Done] (step 4 leftovers before Phase 6) |
| 3     | Folder rename                          | 5     | 5    | [Done]        |
| 4     | Schema system upgrade                  | 6     | 5    | [Done] (step 6 needs Anthropic credit, before Phase 6) |
| 5     | Mobile app catches up with web         | 8     | 7    | [In progress] (step 8: phone test left) |
| 6     | Hardening, cleanup, go live            | 6     | 0    | [Pending]     |
|       | Total                                  | 40    | 30   |               |

"Done" counts only steps the owner has committed. A step that is delivered but not yet committed is not counted.
Step counts can change if a step is added or split. Then update this table and say so in docs/history. (Phase 1 went from 6 to 7 steps on 2026-11-12.)

## Phase 0: Planning documents

1. [Done] Write docs/ROADMAP.md, docs/PROJECT-BRIEF.md, docs/history/ (this step).
2. [Done] Owner commits these to branch `next-migration`.

## Phase 1: Safety net (CI and security checks)

Why first: every later phase changes code. CI must catch mistakes before they reach production.
Today: backend CI has tests (about 260) and typecheck, no lint. Web CI has lint, typecheck, build,
no tests. Mobile has no CI. Nothing checks dependencies for known security problems.

1. [Done] Add Dependabot config (.github/dependabot.yml) for backend, web, mobile. GitHub reads it only from `main`, so it starts working at the Phase 6 merge. Mobile gets security updates only (Expo packages must match the SDK).
2. [Done] Add `npm audit` (high severity, production deps) as a separate non-blocking job in backend and web CI. Later we make it blocking.
3. [Done] Add mobile CI workflow `.github/workflows/mobile-tests.yml` (typecheck only for now). First run may be red because mobile type errors were never checked. Fixing them is part of step 7.
4. [Done] Add Vitest to web and a first set of 49 tests for pure functions (blueprint-diff, blueprint-check, blueprint-view, plan-cta). `npm test` runs in web CI. React components are not tested yet.
5. [Done] Add backend lint (ESLint with typescript-eslint, focus on forgotten and misused promises) as a separate NON-blocking CI job. It has never run on this code, so the first run only shows the number of findings. Decision later: fix and make blocking, or keep as a warning.
6. [Postponed to Phase 6 merge gate, owner decision 2026-11-13] (new step) Rebuild branch `next-migration` from current `main`. Reason: GitHub shows next-migration is 5 commits ahead and 1541 commits behind main, and it holds a stale workflow `frontend-tests` that is not in the project ZIP. A later merge into main would conflict. Owner steps (needs approval, it deletes a branch): delete next-migration, create it again from main, upload the files that differ from main (list in docs/LATEST-STEP.md after this step), delete the stray MANIFEST file at the repo root.
7. [Done] Verify CI on `next-migration`: frontend TypeScript errors fixed in 4 files and all workflows hardened. Owner committed it (41aaad3). GitHub runs seen green: backend-tests #117, mobile-tests #2, frontend-tests #3 (a stale leftover workflow, see docs/history). web-tests not seen in the screenshot. Still unknown: audit and lint job results.

## Phase 2: Express 4 to Express 5 (backend)

Audit result (read only): low risk. No wildcard routes, no app.del, no req.param, no
res.send(number). req.query is only read. asyncHandler already forwards errors. Node 22 is fine.
Places that need real testing: Inngest express adapter, Lemon Squeezy webhook (express.raw),
Vercel Express preset, @types/express 5 (new typecheck errors are expected).
Note: the old app.ts comment named a package.json "overrides" for body-parser that did not exist. Step 5 adds a real one (^2.4.0), because the CVE-2026-111181 fix is in body-parser 2.4.0.

1. [Done, commit bb9d039, CI green] Change express and @types/express versions in backend/package.json (lockfile is refreshed by CI).
2. [Done] Fix typecheck errors from CI. CI showed none (backend-tests #118 green), nothing to fix.
3. [Done] Fix test failures from CI. CI showed none, nothing to fix.
4. [Partly done, rest postponed by owner 2026-11-13] Preview deploy: API health OK and email sign in OK. Still to test later: generate (async) and edit preview (needs Anthropic balance), Lemon Squeezy webhook (not set up yet), Inngest sync. Run these before the final merge (Phase 6).
5. [Done, commit 3ea03c9, CI green] Update stale comments (app.ts body-parser note, asyncHandler note, PROJECT-BRIEF) and add a body-parser "overrides" (^2.4.0) so the CVE fix is guaranteed.
6. [Delivered, docs only, no dependency was changed] Review web and mobile dependencies (no Express there, only version health). Result is in docs/LATEST-STEP.md.

## Phase 3: Folder rename

Why a separate phase: a rename touches Vercel settings and CI paths. One big change at a time.

1. [Done] Rename `web` to `web-frontend` (files move; ZIP method). Update web CI paths, web README and .github/dependabot.yml directories. Mobile CI paths too (mobile-tests.yml).
2. [Done, by the owner] Owner changes Vercel project synkrave-web: Root Directory to `web-frontend`.
3. [Done] Rename `frontend` to `mobile-app`. Update its vercel.json notes and any docs.
4. [Done inside steps 1 and 3] Update .github workflows (paths and working-directory).
5. [Done] Verify: CI green, preview deploy works, www.synkrave.com unaffected (still on main).

## Phase 4: Schema system upgrade

Why before mobile: mobile should be built once, against the final schema.

1. [Done: owner chose option B on 2026-11-14] Website blueprint gap: the `website` kind has pages, sections, forms but NO data model, login or API. (`website_app` already exists but always includes a mobile app.) Decision: a NEW kind `web_platform`, details in docs/LATEST-STEP.md.
   App blueprint has models and endpoints. Decide and design how website gets data and auth
   (new optional part or new schema version). Mockup or written design first, owner approves.
2. [Done, commit 147bee0, backend-tests #121 green] Implement the approved schema change in backend (schema, prompts, validation, patch layer, export docs).
3. [Done, commit c4bcfdf, web-tests #420 green. Owner approved the mockup] Implement matching web screens and checks.
4. [Done, commit 3a5bed2, backend-tests #122 green] Migrations record: a `schema_migrations` table and a small runner script, so we know which SQL ran.
5. [Done as option B, commit c4bcfdf, web-tests #420 green] Shared folder (owner's idea, accepted; on 2026-11-14 the owner chose the fallback: two copies plus a test that compares them, see web-frontend/tests/kind-drift.test.ts): one place for the blueprint zod schemas and API types,
   used by backend, web-frontend and later mobile-app. Today web-frontend/lib/blueprint-check.ts copies
   backend blueprint-health.ts logic and web types are written by hand, so they can drift apart.
   Start with a small spike: move ONE schema file and the API types, import them from backend and
   web-frontend, and check CI and Vercel preview builds for both. Real risks: Vercel Root Directory
   (needs "include files outside Root Directory"), npm workspaces and lockfile refresh in CI,
   backend is CommonJS and web is ESM/Next. If the spike breaks Vercel or CI, fall back: keep two
   copies and add a test that compares them. Owner approves before the full move.
6. [Postponed by the owner: no Anthropic credit] Verify: CI green (done), one real generation per kind (needs Anthropic credit, owner decides when; before Phase 6).

## Phase 5: Mobile app catches up with web

Audit result: mobile has none of these (0 files): website+app kind, auto-detect, edit preview
(Accept/Reject), fix preview, read images, async generate (/start + status), git push screens
(partly), Vercel preview (partly). Mobile also uses TypeScript 6.0 while the rest uses 5.9.
Mobile must match web in features, but with a mobile-friendly layout.

1. [Done, owner approved the mockups 2026-11-14] Plan screen by screen (what web has, how it looks on a phone). Mockups first, owner approves.
2. [Done, CI green 2026-11-15] Align shared API layer (types, async generate, error handling).
3. [Done, CI green 2026-11-15] Home: kinds, auto-detect, images, background generation.
4. [Done, CI green 2026-11-15] Project screen: tabs, chat edit with preview Accept/Reject.
5. [Done, CI green 2026-11-15] Check and Fix (preview), Git push, Vercel preview.
6. [Done, CI green 2026-11-15] Account, plans, admin parity check.
7. [Done, owner chose option 1 on 2026-11-15: leave versions as they are, no code changed: docs/history/phase-5-step-7-typescript.md] TypeScript version alignment.
8. [Partly done 2026-11-15] Verify: mobile CI green (done: mobile-tests #7 and web-tests #421 green on commit 478f79b), test on a real phone (owner, left; generation and edit need Anthropic credit).

## Phase 6: Hardening, cleanup, go live

1. [Delivered 2026-11-15, review only, no code changed, waiting for commit] Security review (auth, CORS, rate limits, secrets, webhook, image upload limits, the PHP hacking news point the owner mentioned). Result: docs/history/phase-6-step-1-security-review.md
2. [Delivered 2026-11-15, waiting for commit] Cleanup: web diagnostics folder, unused files, test routes, deploy hooks (only when site is final). Result: docs/history/phase-6-step-2-cleanup.md
3. [Delivered 2026-11-15, code side only, waiting for commit] Check the unverified items list (helper chat, mic, edit by chat, Check and fix, Preview, Git push). Live checks left. Result: docs/history/phase-6-step-3-verify-unverified.md
4. [Postponed by owner 2026-11-15: no Anthropic credit] Anthropic funds step, real generation test per kind. Plan: docs/history/phase-6-step-4-anthropic-funds.md
5. [Delivered 2026-11-15 as a checklist, waiting for commit; owner ticks it] Go live checklist (env variables, Sentry, Inngest keys, Neon production, Lemon Squeezy). Result: docs/history/phase-6-step-5-go-live-checklist.md
6. [Plan only, needs owner "yes"] Merge gate: next-migration must be up to date with `main` (see Phase 1 step 6). Owner approves, merge `next-migration` into `main`, verify production. Plan: docs/history/phase-6-step-6-merge-gate-plan.md
