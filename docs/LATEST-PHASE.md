# LATEST PHASE: 42, real model check, run by hand (2027-01-02)

## Built
backend/scripts/model-smoke.ts calls every runnable model once through the same helper as the app and prints PASS or FAIL. .github/workflows/model-smoke.yml runs it by hand. Needs the repository secret ANTHROPIC_API_KEY and Anthropic credit.

It checks only that the request is accepted and a tool call comes back. It does not check the app's real schemas, prompts or output quality.

Changed files: the two above, docs. Includes phases 39 to 41.

No SQL, no new package. No screen change.

## Tested
The script ran once against a fake SDK (four PASS lines).

## NOT tested
A real model call, the workflow, typecheck, tests, CI.

## Open problems
CI result of phases 39 to 42. Result of model-smoke. One real blueprint and one real build.
