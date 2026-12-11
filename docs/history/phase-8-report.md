# LATEST PHASE (read this first): Phase 8

Status: delivered 2026-12-06. The measuring tools and the research are done. The MEASURED numbers are not: they need the owner's run (steps in docs/PHASE-8-FINDINGS.md section 8). Phase 10 is gated on them.

## Built
- docs/PHASE-8-FINDINGS.md: verified model prices, hosting limits, preview comparison for web and mobile, backend option costs, security decisions, a provisional mobile verdict (deliver mobile, approximate preview).
- backend/spike/ (run-spike.ts, rates.ts, scaffolds.ts, prompts.ts, build-check.sh): measures tokens, cost, seconds and build success for one fixed prompt each for a website, a mobile app, an agent and an automation. Web and mobile are measured two ways (model writes everything, or our scaffold plus model writes pages). It stops itself at a dollar cap.
- .github/workflows/spike.yml: manual workflow. Job 1 has the API key and runs only our script. Job 2 builds the generated code with no secrets.
- backend/tests/lib/spike-rates.test.ts: checks the cost table against the official worked example and against models.ts.
- .gitignore: spike-out/ added. Brief and roadmap updated (gate for phase 10, open decisions 11 to 13).
- Nothing in backend/src, no route, no table, no env name, no Mode B file was changed.

## Tested
- RAN in the assistant's sandbox: the spike script in dry-run mode (no model calls) with tsx, including the built-in cost self check, the dollar cap logic and the bad-model-name error; build-check.sh in dry mode; the workflow file parses as valid YAML; the test file's checks ran through a tiny stand-in for vitest (all 4 passed).
- Provider facts were read from the providers' own pages on 2026-12-06 (sources in the findings).

## NOT tested
- Any real call to a model. The Anthropic request code in run-spike.ts (streaming, forced tool call, cache field names) has never run. It may need a small fix on the first real run. A failed call is recorded in the report, it does not lose money silently.
- Typecheck of backend/spike (tsconfig and lint only cover backend/src, and no packages are installed here). The test file was not run by real vitest, so CI is the first real run of it. If CI fails, send me the file name.
- The workflow itself (never run), `npm install` and builds of generated projects, Expo export on Linux, whether the Run workflow button shows for a branch other than main.
- Every number that depends on a measurement: cost per build, seconds per call, whether generated projects build, prompt caching saving, Vercel Sandbox boot time.

## Open problems
- The owner must run the measurement (needs a new Anthropic key, credit, a GitHub secret).
- Vercel Hobby is non-commercial only: moving to Pro is needed before charging anyone (open decision 11).
- models.ts runs Fable 5.1. Fable 5.2 is newer and 20 percent cheaper per token, Sonnet 5.5 is far cheaper. Not changed here, decision 13.
- Several provider facts remain unverified (listed in section 9 of the findings).
- The deferred phase 7 live checks still wait for the same credit.

Phase 8 complete. Write next for phase 9.
