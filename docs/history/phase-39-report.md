# LATEST PHASE: 39, AI calls work with the newer models (2027-01-02)

## Built
1. Forced tool calls replaced for models that reject them (backend/src/lib/tool-call.ts). Haiku 5.5 is unchanged.
2. Build and fix use the person's chosen model. `MODE_A_MODEL_ID`, when set, overrides everyone.
3. Token limits: build group 16000, build spec 10000, photo reading 2000, helper 1500. Photo reading and helper use low effort.
4. The spike script uses the same helper.

Changed files: backend/src/lib/{tool-call,anthropic,blueprint-edit,read-images}.ts, backend/src/codegen/{edit-call,group-call,limits,models,spec-generate}.ts, backend/src/config/helper-knowledge.ts, backend/src/routes/{build,buildEdits,helper-chat}.ts, backend/spike/run-spike.ts, backend/tests/lib/tool-call.test.ts, docs.

No SQL, no new package. No screen change.

## Tested
Helper logic with a fake model answer. Syntax check of changed backend/src files.

## NOT tested
Vitest, a reliable typecheck, CI, a real model call, browser, phone.

## Open problems
Blueprint and chat edit output limits unchanged. A higher build group limit can reach `cost_cap_reached` sooner on expensive models.
