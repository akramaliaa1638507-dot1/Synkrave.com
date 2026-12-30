# LATEST PHASE: voice typing through the server (2026-12-17)

The owner's phone cancels the browser's own speech service before any sound is captured (log: start, aborted, no audiostart), and the voice-cause message is live on main. His phone's own voice typing does not work, so this adds a second way.

## Built
When the phone's own voice typing fails that way, the page remembers it and from then on records a clip (up to 30 seconds), sends it to POST /api/voice/transcribe, and puts the text in the box. The server calls OpenAI (gpt-4o-mini-transcribe). OFF until OPENAI_API_KEY is set in the backend Vercel project; without it the person is told voice typing is not available. Signed-in only, 20 clips per 10 minutes per person (env VOICE_TRANSCRIBE_LIMIT), recording never stored or logged.

New: backend/src/routes/transcribe.ts, backend/tests/db/transcribe.test.ts, web-frontend/lib/api/voice.ts, docs/history/phase-21-voice-cause-report.md. Changed: backend/src/app.ts, config/env.ts, middleware/rateLimit.ts, routes/index.ts, web-frontend/hooks/use-voice-input.ts, components/home/prompt-card.tsx, both privacy pages (OpenAI added, dated 17 December 2026), docs. No SQL.

## Tested
Syntax check only.

## NOT tested
Everything at run time: CI, a real recording, the OpenAI call, Urdu quality.

## Open problems
Costs money per use (OpenAI price list: owner to check). Needs an OpenAI key and billing; the key was not created. The mobile app (native) keeps its own voice code.

Next: upload, check CI, merge; create an OpenAI key, add OPENAI_API_KEY in the backend project, redeploy; test on the phone.


## Addendum 2026-12-19: voice debug stamp
Only web-frontend/hooks/use-voice-input.ts changed (plus this file and the brief log). With ?voicedebug the log now starts with `build voice-2026-12-19-a commit <sha>`, then what the browser supports, which path runs, and on an error: stopped (and by whom: tap, disabled, unmount), audio, canRecord, and which message was chosen. Tested: syntax check only. NOT tested: CI, a phone run.


## Addendum 2026-12-19 (b): forget the server choice when the server is off
web-frontend/hooks/use-voice-input.ts: new forgetServer(), called when transcribeAudio fails with ApiError code voice_unavailable. Stamp is now voice-2026-12-19-c. Tested: syntax check only. NOT tested: CI, a phone run. The earlier addendum's stamp (a) and the step-2 change (b) are superseded by this file.


## Addendum 2026-12-25: owner list of fixes
Helper knowledge (six kinds, website-only deploy, voice, photos, plan change wording, Enterprise by contact) and helper model Haiku 5.5. Recommended model per plan: free Haiku, starter Sonnet, pro Opus, elite and enterprise Fable; /api/build/spec follows it. Web: model descriptions, landing Web Platform card, white upgrade link for paid plans, shorter helper placeholder, compact Account page, menu close button hidden, Back closes the menu.
Tested: syntax check only. NOT tested: typecheck, tests, build, a phone run, Fable as default.
Open: an upgrade proration invoice grants no credits (lib/billing-sync.ts), so a plan changed mid-cycle gets no new credits until renewal.

Web + App: website_app renamed (id unchanged, no SQL); its prompt and 8 templates now plan signed-in pages on the web. Kind order: website, web_platform, website_app, app, agent, automation. NOT tested with a real generation.
