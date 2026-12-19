# LATEST PHASE: web voice input on Android Chrome (2026-12-17)

Two buttons for testers: owner uploaded and saw them working on synkrave.com. The owner then tested the microphone in Android Chrome: Urdu and English (US) showed "Listening..." but no text arrived; English (UK) showed "Microphone is blocked".

## Built
web-frontend/hooks/use-voice-input.ts: interim results are kept and the last one is handed over when the session ends (before, only final results were used, and Android Chrome often sends none). service-not-allowed and language-not-supported now say the language is not available on this device, not "blocked". The generic message now includes the browser's error code.

Changed: web-frontend/hooks/use-voice-input.ts, docs. New: docs/history/phase-21-two-buttons-report.md. No mobile app change (the native app has its own voice code).

## Tested
Syntax check only. Could not be run on a phone.

## NOT tested
Everything on a real Android phone. The cause is an inference from known Chrome behaviour.

## Open problems
If text still does not arrive, the new message shows an error code; ask the owner for it. English (UK) may simply not be installed on that phone.

Next: upload, test Urdu, English (US), English (UK) again.
