# Phase 6, step 3: check the unverified items (code side)

Date: 2026-11-15. The owner has no Anthropic credit for now, so this step does what can be done without it: read the code and add tests that run BEFORE any model call. Everything that needs a model, a real account or a phone is listed as "left" and is carried to the go-live check (step 5) and the funds step (step 4, postponed).

## Item by item
| Item | What the code and tests show | Left (live check) |
|------|------------------------------|-------------------|
| Helper chat | Read: free for all, 20 messages per person per UTC day, counted before the model call with one atomic statement, given back if the model fails, message and history size limits, no tools for the model. NEW backend test (tests/db/helper-chat-route.test.ts): 401 without sign-in, status numbers for a new person, 400 for an empty message or an unknown field, a refused message is not counted. | One real answer (needs Anthropic credit). The chat window on the website and on the phone. Cost of helper messages is not counted in the Admin AI balance (known, written in the card). |
| Mic (voice input) | Read: web-frontend/hooks/use-voice-input.ts uses the browser's own speech recognition, one phrase per tap, handles "not allowed" with a message, and the site allows the microphone only for itself (Permissions-Policy microphone=(self)). Cannot be tested here. | On a phone in Chrome: tap the mic, allow it, say a sentence in Urdu or Hindi and in English, check the text lands in the box. Also check the privacy page says voice input uses the browser's speech service. |
| Edit by chat | Read: backend route and the two-step preview (nothing saved or charged before Accept). Mobile logic run with stubs earlier (7 cases). NEW backend test (tests/db/edit-preview-route.test.ts): 401, 403 on the free plan (preview, estimate, accept), 404 for a bad or foreign project, 400 for an empty instruction or an unknown field, 409 for an archived project, 409 revision_conflict with the current revision, 404 when rejecting an unknown preview. No test calls the AI. | A real preview, Accept and Reject on website and phone (needs credit). |
| Check and fix | Read: check is free and has tests (blueprint-health in web-platform.test.ts); fix preview has a backend route test (fix-preview-route.test.ts, already in the repo); mobile fix preview run with stubs (3 cases). | One real fix preview and Accept (needs credit). |
| Preview (Vercel deploy) | Read: lib/preview-site.ts is pure, HTML-escapes every blueprint string, limits links to internal pages, http(s) and mailto, allows only #rrggbb colours, has no scripts or external requests, marks pages noindex, and only website blueprints get a preview. Vercel token is stored encrypted. | Connect a real Vercel token, deploy one preview, open the link. |
| Git push | Read: owner and repo names are validated before they go into a URL, branch names are encoded, tokens are stored encrypted (AES-256-GCM). Mobile and website sheets have the same flows. | Connect a real GitHub token, push to a NEW empty repo, then try an existing repo and see that it is refused or protected as designed. |

## About the two new test files
They follow the existing fix-preview-route.test.ts line by line (same database mock, same helpers). I could not run them here (no packages in my sandbox). If backend-tests goes red, send the log: I name the file first, then you send that file. If a test is wrong, I fix the test, not the route.

## Verified
- Read the code of every item. Added 2 backend test files (syntax checked only). Nothing else changed.
- NOT run: the two new tests, anything live.
