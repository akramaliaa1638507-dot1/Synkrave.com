# Phase 2 manifest: scaffold web/ (branch next-migration)

Verification status of everything below: READ ONLY. Nothing was installed, built, typechecked or
run (no npm, no network in my sandbox). The first CI run is the first real check.

## Commit order
1. web/ (upload the whole folder, all files NEW)
2. .github/workflows/web-tests.yml (NEW)
   Commit 2 after 1, so the workflow's first run already finds web/. It starts on push, creates
   web/package-lock.json, commits it back, then lint (informational), typecheck, build.

## Files (all NEW, nothing UPDATE)
| Path | Purpose |
|---|---|
| web/package.json | Next 16, React 19, Tailwind 4, Radix, Lucide, TanStack Query. Ranges, not pins: CI resolves them |
| web/tsconfig.json | strict true, alias @/* |
| web/next.config.ts | beforeFiles rewrite /api/* to BACKEND_URL, page security headers, no middleware |
| web/postcss.config.mjs | Tailwind 4 plugin |
| web/eslint.config.mjs | ESLint 9 flat config (next core-web-vitals + typescript) |
| web/components.json | shadcn/ui config (new-york, neutral, lucide) |
| web/.gitignore, web/.env.example, web/README.md | housekeeping |
| web/app/layout.tsx | root layout, noindex until cutover |
| web/app/providers.tsx | TanStack QueryClient (no retry on 4xx, mutations never retried) |
| web/app/page.tsx | placeholder so there is a route to build. Not a screen |
| web/app/globals.css | Tailwind 4 + neutral shadcn tokens (placeholder palette) |
| web/lib/utils.ts | cn() |
| web/lib/api/client.ts | apiFetch, ApiError, sends X-Synkrave-Client: web, 503 and network are never "signed out" |
| web/lib/api/types.ts | AuthUser, Credits (level), hand-written from backend |
| web/hooks/use-session.ts | GET /api/auth/me, 401 gives null, 503/network gives error |
| web/hooks/use-auth-actions.ts | login, register (displayName), logout |
| web/components/ui/button.tsx | one shadcn component, proves Radix + cva wiring compiles |
| .github/workflows/web-tests.yml | web CI |

## Do NOT touch
- backend/** (all of it, including backend/package-lock.json and .github/workflows/backend-tests.yml)
- frontend/** (Expo, until cutover, including frontend/vercel.json)
- web/package-lock.json: never create or edit it. CI writes it. Do not delete it either.
- web/next-env.d.ts, web/.next: generated, gitignored
- The main branch

## Your steps
1. Commit order above, on next-migration. Watch the web-tests run.
2. Vercel: Add New Project, same GitHub repo, name it `synkrave-web` (must start with `synkrave-`, or
   the backend rejects its preview origin on POST requests), Root Directory `web`, Framework Next.js.
   Production Branch: leave main. Previews build next-migration.
3. Env vars: none required. BACKEND_URL is optional (default is synkrave-backend-engine.vercel.app).
   Leave NEXT_PUBLIC_API_URL unset.
4. After the first preview is up, open <preview-url>/api/health in the browser. Expect the
   backend's health JSON. That proves the rewrite.
5. Check TRUST_PROXY_HOPS: this adds a second proxy hop (web project then backend). On the first
   sign-in through the preview, look at sessions.ip_address in Neon. If it shows a Vercel address
   instead of yours, set TRUST_PROXY_HOPS=2 on the backend project.
6. Before cutover (not now): add the production web origin to the backend CORS_ORIGIN, add the
   same origin in Google Cloud Console for Google sign-in, remove robots noindex in app/layout.tsx.
