# Changes, batches 1 to 9

Scope: product copy, plans, model list, buttons, email, feedback, navigation. Templates and prompt
text were NOT changed in this set (planned as the last batch).

## What changed
- Enterprise: web and mobile show "Contact sales" (mailto hello@synkrave.com). Backend refuses
  self-serve checkout for enterprise (409 contact_sales).
- Models (backend/src/config/models.ts and mobile fallback): Opus 5.6 is the recommended model;
  Sonnet 5.6 and Fable 5.2 added; Fable 5.1 removed; Gemini and GPT entries removed.
  Prices are from platform.claude.com/docs/en/about-claude/pricing.
- Buttons: "Build Full Project" and "Blueprint Only" (web and mobile).
- Email: public contact address is hello@synkrave.com everywhere. no-reply@ stays as the sender.
- Password reset email: wording changed, help line added, "never ask by phone" line removed.
- Voice: fallback message no longer mentions the server (no OPENAI key set yet).
- Feedback form: opens as a dialog (web).
- Web: Menu is a tab in the bottom bar; the header menu is hidden on phones where the bar shows.
- Mobile: bottom tab bar (Create, Projects, Account, Menu) on the home, account and projects screens.
- Plans page: COMING SOON card removed (web and mobile). Mobile home banner removed.
- Example chips in the custom sheet removed (web and mobile).
- Landing: voice claim reworded; Enterprise shows "Contact sales".

## Not done
- Templates (count per kind, prompt text). Last batch.
- Logo assets (favicon, Open Graph image): need files.
- Starter / Pro / Elite model gating in code.
- Google search snippet: outside the code.
- Legal pages: pending lawyer review.

## Checks
- Syntax check only (TypeScript transpile). No build, no tests, no phone run.

## Added after the first pass
- Plan access per model (backend/src/config/models.ts, allowedTiers): Starter gets Sonnet 5.6,
  Opus 5.6 and Haiku 5.5; Free gets Haiku 5.5; Pro, Elite and Enterprise get Fable 5.2, Opus 5.6
  and Sonnet 5.6. Haiku is not offered above Starter.
- The models list is filtered by the signed-in plan (GET /models).
- POST generate refuses a model the plan cannot use (model_not_on_plan).
- Mobile fallback list includes Haiku 5.5.
- Still open: the default recommended model is one value for everyone (Opus 5.6). A per-plan
  default (for example Sonnet 5.6 for Starter) needs a small change and a decision.
- Templates and prompt text: not done in this set.

## Last changes
- Starter starts on Sonnet 5.6 (defaultModelFor in backend/src/config/models.ts). The model list
  marks each plan's own default as recommended. Other plans keep Opus 5.6.
- Password reset email shows the logo (web-frontend/public/logo-mark.png) through FRONTEND_URL.
  Set FRONTEND_URL in the backend Vercel project to https://synkrave.com (or the right address).
- Logo files already in the project: web-frontend/public (favicon.png, apple-touch-icon.png,
  logo-mark.png, og-image.png, 1200x630). WhatsApp and Google previews use og-image.png.
  Previews are cached by the platform; re-check after deploy with the platform's debugger.
