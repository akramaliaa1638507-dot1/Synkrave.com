# LATEST STEP (read this first)

Phase 4, steps 3 and 5 (and step 4 from the ZIP before): the website knows the new kind, and a test stops the two copies from drifting apart.
Status: Delivered 2026-11-14. NOT run anywhere: no CI has seen steps 3, 4 and 5 yet.
Done and green: steps 1 and 2 (backend-tests #121, commit 147bee0). Step 6 (one real generation per kind) needs Anthropic credit and is the owner's call.
Step 4 is described in docs/history/phase-4-step-4-schema-migrations.md.
When the next step starts, this file moves into docs/history/ as `phase-4-steps-3-5-web-frontend.md`.

## Step 3: web-frontend (owner approved the mockup in chat on 2026-11-14)
What the person sees for the new kind `web_platform`:
- Home category card "Web Platform Blueprint" (monitor icon from the server), tab "Web Platform", a subtitle, a placeholder and 4 example prompts.
- Result page: 4 chips (Pages, Sections, Models, Endpoints) and the label "Web Platform".
- Recent projects: a monitor icon. Projects list: the label "Web Platform" (the list also knows App and Website + App now).
- Diagram: "Website (Next.js)" cards, then "Data and API (Node.js Express)" with models and endpoints.
- Check and fix (in the browser): error when there are no data models; warnings for a model no endpoint uses, models without endpoints, and sign-in off while endpoints need a signed-in person. No complaints about screens.
- Template icons `monitor` and `users` now draw real icons.
Files changed: lib/api/templates.ts, lib/api/detect-kind.ts, lib/category-copy.ts, lib/blueprint-view.ts, lib/blueprint-check.ts, components/project/diagram-view.tsx, components/app/main-menu.tsx, components/home/template-icon.tsx, components/projects/projects-screen.tsx, tests/blueprint-view.test.ts, tests/blueprint-check.test.ts.

## Step 5: option B (owner's choice)
Two copies stay (backend and website), and a new test compares them: web-frontend/tests/kind-drift.test.ts. It reads the backend source as text and fails if these differ: the backend kind list, the website BlueprintKind type, the detect-kind list, the server's template categories, the home screen copy, the labels, the chips, the checks. This is exactly the failure that would have crashed the home screen when `web_platform` was added.
Also: .github/workflows/web-tests.yml now also starts when backend/src/db/schema/blueprint-common.ts or backend/src/config/template-types.ts change.
Not done on purpose: moving schemas into a shared folder. The risks (Vercel Root Directory, npm workspaces, lockfile refresh, repo-update skipping lockfiles) are not worth it yet. It can be revisited later.

## Verified
- Read only. I compared the five kind lists with a script that follows the same patterns as the test (they agree). NOT run: install, typecheck, lint, tests, build. The website tests are also type checked by `next build` (tsconfig includes tests), so a typing slip in a test would fail the build too.
- Most likely first CI problems: a TypeScript type in tests/kind-drift.test.ts or lib/blueprint-check.ts, or a lucide-react icon name (`Monitor`, `Users`).

## Owner steps
1. Upload the ZIP with `repo-update`. It also carries step 4 if you have not uploaded that yet.
2. Check backend-tests (steps 2 and 4) and web-tests (steps 3 and 5). If one is red, send its log: I name the file first, then you send that file.
3. Then open the Vercel preview of next-migration: the home screen must show the new "Web Platform" tab and still show the others.
4. Step 6 later, when Anthropic credit is available.
