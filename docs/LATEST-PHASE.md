# LATEST PHASE: web voice input, diagnostic (2026-12-17)

The previous voice change is live, but on Android Chrome with English (US) the box stays empty and "Listening..." stays on. The cause is unknown.

## Built
Opening the site with ?voicedebug in the address shows a small event log under the box (start, audiostart, speechstart, result, error, end, with times). Nothing changes without it.

Changed: web-frontend/hooks/use-voice-input.ts, components/home/prompt-card.tsx, docs. New: docs/history/phase-21-voice-report.md.

## Tested
Syntax check only.

## NOT tested
On a phone.

## Open problems
Voice still does not work on the owner's phone. The log will show whether the microphone hears speech at all.

Next: owner opens synkrave.com/?voicedebug, taps the microphone, speaks, waits 10 seconds and sends a screenshot.
