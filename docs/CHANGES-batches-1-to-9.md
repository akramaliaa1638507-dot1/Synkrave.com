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

## Templates (batch 7, partial)
- Added two templates per kind (12 new): restaurant and photography (website), invoice reminder and
  lead routing (automation), order status and lead qualifier (agent), fitness booking and expense
  tracker (app), gym site with members app and tutoring site with student app (website + app),
  client portal and staff scheduling (web platform). All are fixed prompts (promptMode "fixed").
- Fixed counts now: Website 6, Automation 7, AI Agent 6, App 5, Website + App 5, Web Platform 5
  (plus one Custom in each kind). The target of about 8 per kind is not reached yet: each prompt
  still needs a review pass against the kind rules in lib/kind-prompts.ts, and the mobile
  catalog should be checked for its own list.
- Web menu: search box, Recent list and Log out row removed.

## Templates, final set (batch 7 complete)
- Each kind now has 8 fixed templates, plus one Custom:
  Website: grocery, e-commerce, real estate, medical clinic, restaurant, photography, salon, law firm.
  Automation: low-stock reorder, leave and payroll, failed payment, shipment delay, month-end close,
  invoice reminder, lead routing, support email triage.
  AI Agent: booking, course tutor, account access, wallet and fraud, order status, lead qualifier,
  customer FAQ, HR policy assistant.
  App: salon booking, food delivery, fitness tracker, fitness class booking, expense tracker,
  study planner, habit tracker, event ticketing.
  Website + App: restaurant, online course, clinic, gym, tutoring, hotel, salon, real estate.
  Web Platform: members club, service booking, property listings, client portal, staff scheduling,
  job board, event registration, community forum.
- Icons used by the new templates were added to template-icon.tsx.
- Which templates are used most is not known from data yet; the set is chosen on expected demand.
  Re-order after real usage numbers are in (admin stats show top templates).

## Prompt check against lib/kind-prompts.ts (done)
- Every fixed prompt was read against the kind rules (website, automation, agent, app,
  website and app, web platform). Checked: no invented facts or results, the unattended rule for
  automations that message customers, forms with a clear destination, the stack names, and the
  size limits for website and app plans.
- Changed: the two automations that send customer messages now say they run unattended. The law
  firm page no longer promises case results (placeholders instead).
- Not checked: the output of a real generation run. The rules are checked by reading, not by
  running the generator. Run one build per new template before the launch.
