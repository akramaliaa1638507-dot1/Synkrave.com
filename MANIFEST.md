# Diagnostics step manifest (branch next-migration)

Status: READ ONLY. Not built, typechecked or run (no npm in my sandbox). CI is the first check.

## Commit order (one commit, to save Vercel deployments)
1. web/app/diagnostics/page.tsx (NEW)
2. web/app/diagnostics/diagnostics-client.tsx (NEW)

Both files go in the SAME folder web/app/diagnostics/. Type the full path when you create each file.

## Do NOT touch
backend/**, frontend/**, web/package-lock.json, web/app/page.tsx, web/lib/**, web/hooks/**,
.github/workflows/**, the main branch. Nothing existing is changed, this step only adds files.

## Your steps
1. Backend project env: PREVIEW_ORIGIN_TEAM_SLUG=akramaliaa1638507-dots-projects (or the slug of the team
   that owns the web project), then redeploy the backend. Without it logout and generate return 403 on
   the preview. Do this in the same sitting as step 2 so you spend one deployment, not two.
2. Commit the two files. Wait for the web-tests run (typecheck and build) and the Vercel preview.
3. Open https://synkrave-web-git-next-migration-akramaliaa1638507-dots-projects.vercel.app/diagnostics
   (NOT synkrave-web.vercel.app).
4. Run the tests in the page order: 1, 2, 3, then 4 in Neon, then 5.
5. Before cutover: delete the web/app/diagnostics folder.
