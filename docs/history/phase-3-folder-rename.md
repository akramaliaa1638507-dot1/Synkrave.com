# Phase 3: Folder rename (index)
One file per step. The newest step is in docs/LATEST-STEP.md, older ones are in this folder.

| Step | What | File | Status |
|------|------|------|--------|
| 1 | Rename web to web-frontend, CI paths, dependabot | docs/LATEST-STEP.md | Delivered |
| 2 | Vercel Root Directory to web-frontend (owner) | docs/LATEST-STEP.md | Pending |
| 3 | Rename frontend to mobile-app | | Pending |
| 4 | Workflow paths and working-directory | | Pending |
| 5 | Verify CI, preview deploy, www.synkrave.com | | Pending |

## Decisions of this phase
- 2026-11-13: The Vercel project keeps the name `synkrave-web`. Only the folder is renamed. The backend trusts preview URLs by project name, so renaming the project would break sign in on previews.
