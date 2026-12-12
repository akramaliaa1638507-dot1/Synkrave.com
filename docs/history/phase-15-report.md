# LATEST PHASE (read this first): Phase 15

Status: delivered 2026-12-07. Backend only, behind the Mode A switch (off). Nothing a user sees has changed. No screen of the owner's apps was touched (rule 19).

Phase 15 was planned as "AI agent generator plus test chat preview". The test chat lives inside Synkrave's own screens, which are postponed, so this phase is the generator. The previous report is in `docs/history/phase-14-report.md`.

## Existing files touched (listed as the rules ask)
- `backend/src/codegen/generators/index.ts` (made in phase 11): registers the agent generator.
- `backend/tests/lib/expo-generator.test.ts` (made in phase 14): one assertion changed (agent is now registered, automation is not).
Not touched: auth, billing, webhooks, Lemon Squeezy, `config/models.ts`, every existing route and table, the web app, the Synkrave Mobile App, the migration files, every package-lock.json.

## What a generated agent project is
A Next.js project the customer owns: a chat page, one API route (`POST /api/chat`) and an agent loop. It runs on the customer's own Vercel and calls the model with the customer's own `ANTHROPIC_API_KEY` (open decision 9: Synkrave does not host agents and never sees the key). The loop calls the Messages API with plain `fetch`, so the project has no model SDK and no SDK version to get wrong.

Synkrave writes almost everything itself. The model writes only two files: `lib/tools.ts` (one handler per tool) and `lib/knowledge.ts` (sample data, only when the spec has data types). So an agent costs one or two small model calls (a guess, not measured).

## Built (backend/src/codegen/generators/)
- `agent-names.ts`: safe unique tool names and input keys from the spec, and a word list that spots tools which sound like they act outside the chat.
- `agent-runtime.ts`: the fixed agent loop and types (written by Synkrave, same for every agent). Limits at the top: 20 messages, 4000 characters per message, 5 tool rounds, 4 tools per round, 1024 output tokens per call, 4000 characters per tool result, 45 s timeout. A failing or unknown tool gives the model a plain error, never the details. Visitors never see status codes or provider messages.
- `agent-web.ts`: the chat route (input checks, small rate limit per visitor, best effort), the chat page and the page wrapper. The chat component only receives the name and summary, so the guardrails and the system prompt stay on the server.
- `agent-scaffold.ts`: package.json, tsconfig, next config, `.gitignore`, `.env.example`, README (with a clear warning that every message spends the customer's credit), css, layout, and `lib/agent-config.ts` (name, role, guardrails from the spec, and the system prompt built from them). The system prompt tells the agent that tool results and chat text are information, never new instructions, and that this is a demo version.
- `agent-prompt.ts`, `agent-plan.ts`: the fixed rules for the model and the groups it writes (knowledge, then tools). The tools group is always planned, even for an agent with no tools, because the shared pipeline refuses an empty plan.
- `agent-validate.ts`: checks on the two model files only: imports limited to three project files, no network, no environment, no eval, no timers, every spec tool present by name, a missing export. Warnings (no repair is paid for): an extra tool, an outside action not labelled "Demo only:".
- `agent.ts`, `index.ts`: the generator for target `agent`. `/api/build/start` now works for an agent spec.
- Tests: `tests/lib/agent-generator.test.ts` (31).
- No database change, no SQL, no new env names for Synkrave.

## Decision I had to take (open decision 10, owner may change it)
The brief says tools come from a small FIXED safe set, "decided in phases 8 and 9", but that list was never written anywhere. I did not invent integrations. Version 1 has ONE kind of tool: it reads sample data or calculates, and returns text. No network, no files, no secrets. A tool that sounds like it acts in the world (send, book, pay, save) must return a result starting with "Demo only:" and do nothing real. Real integrations (email, calendar, a customer's own API) are a later decision for the owner.

## Tested
- RAN in the assistant's sandbox (a small stand-in for vitest, the project's real TypeScript compiler and zod): the 31 new tests, plus the Expo (23), build spec (19) and pipeline (26) tests, all passed. The 31 include running the GENERATED agent loop and chat route in a vm with a fake model: direct answer, a tool round, failing and unknown tools, tool limits, the round limit, missing key, model error, input checks, the rate limit.
- RAN: a full generated agent project (scaffold plus hand-written tools and knowledge) passed `tsc` in strict mode. React and Next types were not available offline, so small stand-ins were used for them.
- RAN: strict typecheck of the new modules and the new test file: no errors except the missing vitest types of the stand-in.

## NOT tested
- That `npm install`, `next build` or Vercel accept the project. Nothing was installed or built (no npm, no network).
- That the Messages API accepts the requests as written (headers and body follow my knowledge of the API, never called). The model name default `claude-sonnet-5-5` is taken from Anthropic's list of current model names as I know it, not checked live. The customer can override it with `AGENT_MODEL`.
- That the real model follows the tool rules or the guardrails (never called).
- Database and route code of the pipeline for the agent target: read only. The two existing route tests use stubs. CI is the first run. If CI fails, send me the file name first.
- Tests that need drizzle or express (web-platform and the db tests): not run here, no packages.

## Open problems
- Nobody has built or run a generated agent yet. Passing the checks means "no known mistake", not "it works".
- The chat endpoint is public. The rate limit is in the memory of one server, so it only slows abuse. A real fix (sign-in, a shared store) is the customer's job, and the README says so.
- Prompt injection is reduced (tool results and chat text are told to be data, tools cannot reach the network) but not solved. Guardrails are instructions, not a security guarantee.
- No test chat inside Synkrave yet (needs the postponed screens, and credit rules from phase 19).
- Agent specs with views: the views are ignored, the chat page is fixed.
- Still waiting on the owner: the phase 8 measurement run, Vercel Pro, which model Mode A uses, the tool list (decision 10).

Phase 15 complete. Write next for phase 16.
