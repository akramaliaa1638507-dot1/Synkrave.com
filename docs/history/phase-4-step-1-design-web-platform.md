# Phase 4, step 1: design of the missing website kind (web_platform)

Phase 4, step 1: design of the missing website kind (written design, no code).
Status: Done. The owner chose option B on 2026-11-14. Delivered in docs ZIP phase4-step1 and again inside the step 2 ZIP (the owner uploads all of Phase 4 at the end).

## The gap (read from the code, nothing was run)
Kinds today: website, automation, agent, app, website_app (backend/src/db/schema/blueprint-common.ts).
- `website`: pages, sections, forms, integrations. No data tables, no API, no login.
- `app`: models (data tables), endpoints (API), login, screens, blocks.
- `website_app`: website + mobile app sharing models and endpoints. It always includes an Expo app.
Missing: a website that needs login and stored data but NO mobile app (membership site, booking site, directory).
The old ROADMAP text missed that `website_app` exists.

## Options the owner saw
A: add optional parts to `website`. B: a new kind. C: do nothing. Owner chose B (2026-11-14).

## Design of the new kind (to be built in steps 2 and 3)
- Name: id `web_platform`, title "Website with login and data". Not `web_app`: it is too close to `website_app` and would cause typos and confusion. The owner may still ask for another name before step 2.
- Parts: pages, sections, forms (from `website`) + models, endpoints, integrations (from `app`) + brief, design, stack + a login rule (the same login setting `app` has: none, email, social, phone). NO screens and NO blocks.
- It reuses the item schemas of `website` and `app`, the way `website_app` does, so ids keep their meaning: page_, sec_, form_, model_, api_, int_. A patch aimed at a collection works the same way.
- Stack is fixed: Next.js website (ssr by default) + one Node.js Express backend. No mobile app.
- Integrity checks reuse the website and app checks (unknown references, duplicate ids). Extra rule to decide in step 2: an endpoint that needs a signed-in user needs login not set to `none`.
- Detection (backend/src/lib/detect-kind.ts): today "website and app both mentioned" gives `website_app`. New rule: website words plus login or data words and NO app words gives `web_platform`.
- Starter templates: 3 (membership site, booking site, directory). Written in step 2b.
- Out of scope: the mobile app (Phase 5), a new database table (kinds look like they are stored inside the blueprint JSON: no SQL file mentions website_app; step 2 must confirm before writing code).

## What step 2 touches (backend, every file that mentions website_app today)
New: db/schema/web-platform-blueprint.ts, config/template-data/web-platform-templates.ts.
Changed: config/template-types.ts, config/templates.ts, db/schema/blueprint-common.ts, db/schema/blueprint-kinds.ts, lib/blueprint-health.ts, lib/detect-kind.ts, lib/export-bundle.ts, lib/export-docs-app.ts, lib/export-project.ts, lib/kind-prompts.ts, lib/kind-tools.ts, routes/detectKind.ts, tests/lib/detect-kind.test.ts, plus new tests.
Proposal: split step 2 into 2a (schema, kind registry, detection, tests) and 2b (prompts, templates, export docs) so each commit is small and CI proves it.

## What step 3 touches (web-frontend)
components/app/main-menu.tsx, components/project/diagram-view.tsx, lib/api/detect-kind.ts, lib/api/templates.ts, lib/blueprint-check.ts, lib/blueprint-view.ts, lib/category-copy.ts, tests/blueprint-check.test.ts, tests/blueprint-view.test.ts. A mockup of the new category card comes first (rule 3), code only after approval.

## Risks
- Two near identical names (`website_app`, `web_platform`): mitigated by the name above and by tests that list all kinds.
- Prompts for the new kind need one real generation to judge quality. That needs Anthropic credit (owner decides when, Phase 4 step 6).
- web-frontend/lib/blueprint-check.ts copies backend logic by hand (see Phase 4 step 5). Both must be updated in step 3.

## Verified
- Read only: backend schema files, kind registry, templates, and a search for every place that names `website_app`. NOT run: install, typecheck, tests, build.
