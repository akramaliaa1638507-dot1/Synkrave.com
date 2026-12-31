# LATEST PHASE: 31, unused-share refunds and yearly plans (2026-12-31)

## Built
Owner's decision: within 14 days, refund the share matching unused credits. Text updated on web refunds, web terms and mobile terms. Any approved Paddle refund (full or partial) now removes the unused credits of that payment. Admin only: GET /api/admin/refund-quote?email= shows the unused percent per payment. Monthly/Yearly choice on the web and mobile Plans screens; yearly prices back on /pricing.

Paddle needs six prices (monthly and yearly for Starter, Pro, Elite) and six PADDLE_*_PRICE_ID settings. No new SQL.

## Tested
Syntax parse only.

## NOT tested
CI, typecheck, tests, build, any Paddle call.

## Open problems
Paddle is the merchant of record and may still give a full refund where the law requires it. A partial refund given for another reason also removes the unused credits. Credits can still be spent between the quote and Paddle approving the refund.
