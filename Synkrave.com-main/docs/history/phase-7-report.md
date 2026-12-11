# LATEST PHASE (read this first): Phase 7

Status: complete 2026-12-05 (with deferred live checks).

## Built
- docs/PHASE-7-RUNBOOK.md with the owner's ordered steps.
- Merge gate closed: the owner's git output shows origin/main and origin/next-migration are the same commit, 2a86a0d2f5a8b66e0f816b852e69c57bb0c4d3c3. Production already runs the renamed folders.
- Branch rule decided: keep working on next-migration. `main` is not touched by new phases until the owner says so.
- Brief, roadmap and history rules now use real phase numbers and ZIP names (Synkrave_phase7.zip, Synkrave_phase8.zip, and so on).

## Tested
- Ran by the owner in Termux: git rev-parse showed the two branches equal. Nothing else was run. Documents only (read only).

## NOT tested
- Neon schema_migrations check, go-live checklist ticks, all live checks with Anthropic credit (generation per kind, chat edit, Check and fix, photo reading, Vercel preview, Git push, phone test). Deferred to the credit day, together with phase 8.
- That production deploys cleanly from main (not looked at).

## Open problems
- Anthropic credit is empty. It blocks the deferred checks and phase 8's measurements.
- Dependabot branches exist on GitHub (for example @anthropic-ai/sdk 1.8.0). Not merged, on purpose.
- The "PHP hacking news" point is still unknown. Not blocking.

Phase 7 complete. Write next for phase 8.
