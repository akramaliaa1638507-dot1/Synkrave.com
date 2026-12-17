# LATEST PHASE: 21 follow-up, AI error message fix (2026-12-17)

PR 20 merged, main CI green, but the live Build still showed the generic message. Cause: the previous change was wrong for this path. The build and blueprint routes wrap provider errors in their own 502 *_upstream_error, so they never reach the new handler, and the web app hid every 5xx message.

## Built
The web app now shows the server's sentence for codes ending in _upstream_error.

Changed: web-frontend/lib/api/describe-error.ts, generation.ts, docs.

## Tested
Read the code only.

## NOT tested
CI, live.

## Open problems
No Anthropic balance. The Unused code CI step fails because it cannot find typescript (CI setup).

Next: upload, CI, merge.
