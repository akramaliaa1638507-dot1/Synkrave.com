# LATEST PHASE (read this first): Phase 11

Status: delivered 2026-12-06. Backend only, behind the Mode A switch (off). Nothing a user sees has changed.

Phase 11 as first planned (generator, screens in both apps, live preview) did not fit one reply and the screens and the preview need things the generator does not (a mockup, an owner account for the sandbox). It was split: **11 generator (this one), 12 screens in both apps, 13 live preview.** All later phases moved up by two. The plan is now 16 phases, 7 to 22.

## Existing files touched (listed as the rules ask)
- `backend/src/codegen/generator.ts` and `backend/src/codegen/pipeline.ts` (both made in phase 10): the generator's `validate` hook now receives the build spec too, and the pipeline passes it.
- `backend/src/routes/build.ts` (made in phase 9): registers the built-in generators and adds one route.
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, every other route and table, the web app, the Synkrave Mobile App.

## Built (backend/src/codegen/generators/)
- `web-names.ts`: deterministic names. A route per view (the home view becomes "/"), slugs, TypeScript type names and property names, a safe npm name. Same spec, same names, always.
- `web-scaffold.ts`: the files Synkrave writes itself, so the model spends no tokens on them and cannot get them wrong: package.json (versions copied from the owner's own web app), tsconfig, PostCSS, next config, .gitignore, README, `app/globals.css` with the brand colour as a Tailwind theme colour, `app/layout.tsx`, `lib/site.ts` (site name and navigation), `lib/types.ts` (a TypeScript interface per data type). Everything from the spec goes into code through JSON.stringify, so a quote or line break in an app name cannot break a file.
- `web-plan.ts`: the groups the model writes, one call each: shared (header, footer, and a clearly labelled DEMO sign-in page if the spec asks for accounts), data (`lib/data.ts`), then the views two per call. Export names, paths and the features of each page are written into the instructions.
- `web-prompt.ts`: the fixed rules (Next.js 16, Tailwind 4, only next, react, react-dom, no network, no backend, accessibility, no placeholders). Cached on every call.
- `web-validate.ts`: checks for the mistakes that break `next build` or the "no backend" promise: packages the project does not have, hooks or handlers without "use client", metadata in a client file, a page without a default export, network requests, eval, a data file that does not export what the pages expect. Soft cases (remote images, innerHTML, env variables, server actions) are warnings and never cause a paid repair.
- `web.ts`, `index.ts`: the generator for target `web`, registered when the build routes load. `/api/build/start` therefore works for web specs (website, web platform, and the web half of website plus app). Expo, agent and automation still answer 501.
- `GET /api/build/jobs/:id/file?path=`: the content of one generated file, owner only.
- Tests: `tests/lib/web-generator.test.ts` (28), plus a new test in `tests/db/build-start-route.test.ts` for the file route.
- No database change, no SQL, no new env names.

## Tested
- RAN in the assistant's sandbox (stand-in for vitest, same zod and TypeScript compiler as the project): the 28 new tests and all earlier pure tests (83 in total), all passed. The tests include: every TypeScript file Synkrave writes parses with the real TypeScript compiler, including with a nasty app name; a hand-written realistic site (header, footer, data, three pages with a form) passes every file check and every web check with zero problems; and each web check triggers on its own bad example. One real bug was found and fixed by these tests (a field named "!!!" got the name "item" instead of "field5").
- RAN: strict TypeScript check (TS 6.0.3) of all the pure modules including these: no errors.

## NOT tested
- That `next build` accepts anything produced here. Nothing was installed or built (no npm, no network). Phase 13 is the first real build.
- That the real model follows the rules. Never called. Expect the repair loop to be needed at first, which costs money against the cap.
- The new test in `build-start-route.test.ts`, `pipeline.ts` change, `routes/build.ts` change: read only (they need express, drizzle, PGlite). CI is the first run. If CI fails, send me the file name first.
- Existing tests: not run here.

## Open problems
- Generated code has never been compiled. Passing the checks here means "no known mistake", not "it builds".
- Cost per site is unknown (limits are placeholders). A site with 3 views is about 4 model calls plus any repairs.
- Quality of the generated design is unknown: there is no preview yet, only the file reader.
- Nothing shows any of this to the owner yet: the screens are phase 12. Until then the only way to try it is to call the API (spec, start, jobs, file).
- Web Platform and Website plus App: web side only for now. Expo side comes in phase 14. A spec that needs real login gets a labelled demo sign-in page, nothing real (decision 5, option A, still assumed).
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses.

Phase 11 complete. Write next for phase 12.

Phase 12 starts with a mockup of the two screens (rule 18). It does not start building until you approve it.

## Owner decision after delivery (2026-12-06)
The owner saw the mockup that phase 12 started with and rejected it (it did not match his real screens, and he does not want the existing screens changed). The mockup is discarded. UI phases 12, 13 and 20 are postponed until he asks. The next phase is 14 (Expo generator, backend only). New rule 19 in the brief and a new file docs/UI-REFERENCE.md (from his screenshots) record this.
