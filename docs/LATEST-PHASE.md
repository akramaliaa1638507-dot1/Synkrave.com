# LATEST PHASE: 28, part A: fix a failed deploy (2026-12-30)

## Built
When a build's Vercel deployment fails, web and mobile show the log and offer "Fix with AI". It goes through the normal fix flow: the person accepts, credits apply. New route GET /api/build/jobs/:id/deploy/vercel/:deploymentId/errors. One new test file. Includes phases 23 to 27.

Part B (live preview before deploying) is not started: it needs Vercel Pro and an owner decision.

No new SQL in this phase.

## Tested
Syntax parse only.

## NOT tested
CI, typecheck, tests, build, a real failed deployment.

## Open problems
The log format follows Vercel's documentation and is not confirmed with a real failure. The person presses Deploy again after accepting. Only the first 1,000 characters of the instruction reach the model. A deployment that fails at once, before polling, shows no log.
