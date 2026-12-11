# Synkrave web (Next.js)

Synkrave web app: landing page, sign-in, projects, plans, account and admin screens.

- App Router, TypeScript strict, Tailwind CSS 4, shadcn/ui (Radix), Lucide, TanStack Query.
- `/api/*` is rewritten to the backend in `next.config.ts` (`beforeFiles`). There is no `app/api`
  folder, no middleware and no `proxy.ts`. Do not add one that reads the session cookie to gate or redirect pages. One exception: `app/page.tsx` reads
  the cookie only as a render hint (landing page or app first). It never redirects, so it cannot loop.
- Auth is client-side: `hooks/use-session.ts`, `hooks/use-auth-actions.ts`.
- Environment variables: see `.env.example`. None are required. `NEXT_PUBLIC_SENTRY_DSN` turns on browser error
  reporting (see `instrumentation-client.ts`); without it nothing is sent.
- Vercel: create a project named `synkrave-web` (the backend's preview-origin pattern only trusts
  names starting with `synkrave-`), Root Directory `web-frontend` (the folder was called `web` before Phase 3).
