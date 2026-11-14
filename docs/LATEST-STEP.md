# LATEST STEP (read this first)

Phase 4, step 2: the backend knows the new kind `web_platform` (website with login and data, no mobile app).
Status: Delivered 2026-11-14. NOT run anywhere: no CI, no typecheck, no tests have seen this code yet.
The owner uploads all of Phase 4 at the end. Step 3 (web-frontend) must be uploaded WITH or BEFORE this step reaches a preview that people use (see Risks).
When the next step starts, this file moves into docs/history/ as `phase-4-step-2-backend-web-platform.md`.

## What changed (backend only, code)
New:
- src/db/schema/web-platform-blueprint.ts: the schema. Pages, sections, forms (from website) + models, endpoints, integrations (from app) + brief, design, stack (login none/email/social/phone). No screens, no blocks. Reuses the item schemas and integrity checks of website and app.
- src/config/template-data/web-platform-templates.ts: 3 ready-made templates (members-club-portal, service-booking-portal, property-listings-portal) and 1 freeform (custom-web-platform).
- tests/lib/web-platform.test.ts: 16 tests (schema, usable rule, generation tool, health check, export, templates).
Changed:
- db/schema/blueprint-common.ts (kind added), db/schema/blueprint-kinds.ts (registry tables, usable rule: pages, sections and models)
- lib/kind-tools.ts, lib/kind-prompts.ts (tool, description, system prompt)
- lib/detect-kind.ts (new "account" word bucket: website words plus sign-in or member words and no app words give web_platform; every older rule is unchanged), routes/detectKind.ts (comment)
- lib/blueprint-health.ts (new checkWebPlatformData: no models, unused model, models without endpoints, sign-in off but endpoints need a user)
- lib/export-bundle.ts, lib/export-project.ts, lib/export-docs-app.ts (label and docs: site map, forms, data-and-api, design)
- config/template-types.ts, config/templates.ts (category and registry)
- tests/lib/detect-kind.test.ts (4 new cases)

## Decisions made while reading the code
- No database change: no `kind` column exists (kind lives inside the blueprint JSON) and no SQL file names a kind. Confirmed by reading db/schema/index.ts and manual-sql.
- Kind id is `web_platform`, not `web_app` (too close to `website_app`).
- Preview and deploy stay website-only (lib/preview-site.ts refuses other kinds). A static preview cannot show login or data.
- "Sign-in is off but endpoints need a user" is a health WARNING, not a validation error, so a generation is never rejected for it.
- Patch layer and chat edits needed no change: they work from KIND_COLLECTIONS and KIND_OBJECT_FIELDS.
- Old detection tests still hold: "web app for tracking invoices and payments" stays `website` (no sign-in words).

## Verified
- Read only. Every file that names `website_app` was read, and the compile-time tables (every `Record<BlueprintKind, ...>`) were all extended. NOT run: install, typecheck, lint, tests, check:kinds, build.
- Most likely places for a first CI failure: a TypeScript error in web-platform-blueprint.ts or blueprint-health.ts, the export test (docs/site-map.md path), or the templates import in the new test file.

## Risks
- web-frontend breaks on an unknown category. `CATEGORY_COPY` is a fixed table (web-frontend/lib/category-copy.ts) and `BlueprintKind` there is a hand-written type, so a backend that sends `web_platform` can crash the category picker. Upload step 3 together with this step, or never point a preview of web-frontend at a backend that has this step but not step 3. The mobile app was not checked (Phase 5).
- Icons `users` and `monitor` are new. web-frontend/components/home/template-icon.tsx falls back to a default icon, so nothing breaks, step 3 adds real ones.
- Prompt quality of the new kind is unknown until one real generation (Phase 4 step 6, needs Anthropic credit).

## Owner steps
1. Do not upload yet if you want step 3 in the same upload (recommended). Say "start" for step 3: first a mockup of the new category card, you approve, then code.
2. When uploading: use `repo-update` with the ZIP, then check backend-tests. If it is red, send the log: I first name the file, then you send that file.
