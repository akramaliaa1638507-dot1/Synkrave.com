# LATEST PHASE: 41, voice typing no longer loops to a server that is off (2027-01-02)

## Built
When the server says voice typing is off (voice_unavailable), the page remembers that until it is reloaded. The next phone failure then shows the "check the Google app" message and does not switch to the server again. Web only: the mobile app has no server voice path found in its code.

Changed files: web-frontend/hooks/use-voice-input.ts, docs. Includes phases 39 and 40.

No SQL, no new package. No layout change.

## Tested
Read only.

## NOT tested
Lint, typecheck, tests, CI, browser, phone.

## Open problems
CI result of phases 39 to 41. One real blueprint and one real build with a newer model.
