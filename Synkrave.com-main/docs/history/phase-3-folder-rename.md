# Phase 3: Folder rename (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Rename web to web-frontend, CI paths, dependabot | phase-3-step-1-rename-web.md | Done |
| 2 | Vercel Root Directory to web-frontend (owner) | phase-3-steps-3-5-rename-mobile.md | Done (owner) |
| 3 | Rename frontend to mobile-app | phase-3-steps-3-5-rename-mobile.md | Done |
| 4 | Workflow paths and working-directory | done inside steps 1 and 3 | Done |
| 5 | Verify CI, preview deploy, www.synkrave.com | phase-3-steps-3-5-rename-mobile.md | Done |

## Decisions of this phase
- 2026-11-13: The Vercel project keeps the name `synkrave-web`. Only the folder is renamed. The backend trusts preview URLs by project name, so renaming the project would break sign in on previews.
- 2026-11-13: Steps 1, 3 and 4 are delivered in ONE ZIP (owner asked to finish the phase, then test).
- 2026-11-13: mobile-app/package-lock.json IS in the ZIP (exception to the no-lockfile rule), because mobile-tests runs `npm ci` and has no step that creates a lockfile.
- 2026-11-14: `repo-update` skips package-lock.json. Lockfiles are pushed with git.
