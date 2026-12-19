# LATEST PHASE: web voice input, the real cause (2026-12-17)

The ?voicedebug log from the owner's Android Chrome (English US): "start", then 3.7 s later "error aborted", then "end". There was never an "audiostart". Our code does not call abort(), so the phone's speech service cancelled the session before it captured any sound. This is a phone setting or service problem (for example the Google app has no microphone permission), not a bug in the page.

## Built
When a session is aborted without any sound captured, and the person did not stop it, a message now says the phone's speech service stopped and to check the Google app's microphone permission. Before, this ended silently.

Changed: web-frontend/hooks/use-voice-input.ts, docs. New: docs/history/phase-21-voicedebug-report.md.

## Tested
Syntax check only.

## NOT tested
On a phone. The suggested cause (Google app permission) is likely, not confirmed.

## Open problems
Voice still cannot work on that phone until the phone's side is fixed. A different way (record the sound and send it to a speech-to-text service) would work on any phone but costs money per use and sends voice to a third party. Not built.

Next: the owner checks the Google app's microphone permission and tries again.
