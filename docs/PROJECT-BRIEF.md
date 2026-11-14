# Synkrave Project Brief

Hand over ONE thing: the latest full project ZIP (it already contains this file, docs/ROADMAP.md and
docs/history/). Download it from GitHub branch `next-migration` after committing the latest docs.
Then say: "Read the brief and roadmap, check the ZIP, tell me which steps are done and which are
left, then continue with the next step."

## What Synkrave is

Synkrave turns a text prompt into a structured blueprint for: websites, websites plus mobile apps,
mobile apps, AI agents, and AI automations. People can edit the blueprint by chat, check and fix it,
export it (docs, ZIP, GitHub, Bitbucket) and preview websites on their own Vercel.
Today it makes blueprints only. It does NOT generate real source code. Building real source code is out of scope for the current roadmap.

## Folders (after Phase 3)

- `backend/`  Express 5 API on Vercel (Neon Postgres, Drizzle, Inngest, Anthropic SDK, Lemon Squeezy, Sentry).
- `web-frontend/` Next.js 16 website (renamed from `web`; `main` still has `web` until the final merge) (Tailwind 4, TanStack Query, Zustand). Live at www.synkrave.com.
- `mobile-app/` Expo / React Native app (renamed from `frontend`; `main` still has `frontend` until the final merge). KEPT on purpose: it is the mobile app.
- `.github/workflows/` backend-tests, web-tests and mobile-tests.

Phase 3 renamed `web` to `web-frontend` and `frontend` to `mobile-app` (on branch next-migration only, until the final merge).

## Where we are

Read docs/LATEST-STEP.md first (the newest finished step), then docs/ROADMAP.md, "Progress tracker". The tracker and docs/history/ are the source of truth.
Do not trust a summary from a chat. Verify against the ZIP (the owner learned this the hard way).

## Working rules (from the owner)

1. Reply in Urdu (Nastaliq script), very simple words, short, numbered, one step at a time.
   The owner dictates by voice, so be tolerant of typos and mixed Hindi/Urdu/English.
   If he says he did not understand, explain again more simply, do not repeat.
2. Code, file contents and commit messages in English. No em dashes anywhere.
3. Never create files, ZIPs or code until he says "start". UI changes: mockup first, code after approval.
4. Say the verification level of every deliverable: ran, typechecked, or read only. Be direct about untested work.
5. Every reply says which phase and step it belongs to. Every ZIP is named with phase and step,
   for example `phase2-step1-express5.zip`.
6. DELIVERY: every delivery is the owner's FULL project ZIP with all changes already applied
   (same top folder, every file), named with phase and step, for example `Synkrave_com-main_phase2-step1.zip`.
   Never send only a few changed files. Never delete or overwrite earlier ZIPs (old ones become
   unavailable for him to download). Next to the project folder, put `MANIFEST-<phase>-<step>.md`
   listing the changed files; it is outside the project folder so it is never committed.
   Also list the changed paths in chat. Files are always COMPLETE files, never snippets.
   Never print long code in chat.
7. One commit per step (Vercel Hobby deploy limit: 100 deploys per day). No package-lock.json in ZIPs,
   CI refreshes the lockfile on `main` and `next-migration`.
8. The owner works from a phone. He uploads ZIPs with `repo-update` in Termux (it commits and pushes). It SKIPS every package-lock.json, so a lockfile change needs a git push from ~/Universal-Repo-Updater/repos/Synkrave.com or the GitHub web upload. Give him exact commands to copy, one step at a time. Same path replaces the file. Never delete then re-upload.
9. Branch: all work on `next-migration`. Never commit to `main` before the Phase 6 merge gate.
10. Challenge ideas before agreeing. One question at a time. Never guess Vercel or Neon settings.
11. File size: if a file passes 200 to 250 lines, split only if it is safe (no circular imports), otherwise say so.
12. Lint rules in web: no component chosen into a variable (use switch), no setState in effect, no apostrophes in JSX.
13. After every step, update the progress tracker in docs/ROADMAP.md and keep history PER STEP: the newest step in docs/LATEST-STEP.md (outside the folder), older steps in docs/history/. When a new step starts, move LATEST-STEP.md into docs/history/ and write a new one (see docs/history/README.md).

## Facts that matter

- Production domain www.synkrave.com runs `web` from branch `main` (on next-migration the folder is `web-frontend`) (Vercel project synkrave-web).
  WARNING: since 2026-11-14 the Vercel Root Directory of synkrave-web is `web-frontend` (one setting for all branches). `main` still has `web`, so a NEW production deploy from `main` fails until the Phase 6 merge. Do not push to `main` and do not press Redeploy on production before then. The live site keeps running.
  Backend Vercel project: synkrave-backend-engine.
- Backend CI also runs on `next-migration`, and refreshes package-lock.json there.
- Never overwrite backend CORS_ORIGIN (value unknown, Sensitive).
- Anthropic funds stay untouched until the end (Phase 6). Generation failing with "credit balance too low" is expected before that.
- Pricing rule: strict 2x credit markup on token cost.
- Custom prompt limit is 1,000 characters everywhere.
- Google sign-in is in Testing mode on purpose.
- Test on the real domain or the branch address, never on a random preview URL for Google sign-in.

## Audit findings (2026-11-12, read only, not run)

Working in code: 5 blueprint kinds with zod validation and cross-reference checks; async generation
(Inngest) with refund on failure; chat edit (patch ops) with Accept/Reject proposals; Check and Fix;
export docs, ZIP, GitHub and Bitbucket push (one commit); admin panel; billing; Sentry.
Partial: Vercel deploy is only a static HTML preview of a website blueprint (no scripts, forms do not submit).
Agent export has only system-prompt.txt, automation export only .env.example, the rest is docs.
Not built (and not planned in the roadmap): source code generation, build sandbox, agent or automation runtime.
Missing: web tests, security scanning, mobile CI, migration records, root documentation (this file fixes that).
Mobile app is far behind web (no website+app kind, auto-detect, edit preview, fix preview, images, async generate).
