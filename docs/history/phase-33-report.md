# LATEST PHASE: 33, better design prompts and Enterprise sheet (2027-01-01)

## Built
Website code prompt now asks for a palette, varied layouts and a look that follows the person's words (it said "everything else is slate or white"). Build spec prompt always sets a colour and a mood. Website blueprint prompt asks for a fitting palette and no invented testimonials. Enterprise pricing sheet (PDF, given to the owner, not in the repository): from $299 a month for 25,000 credits, as in config/plans.ts. Includes phase 32 (passkeys, needs its SQL first). Free blueprints stay on Haiku (owner).

## Tested
Syntax parse. The PDF was rendered and looked at.

## NOT tested
CI, and no model has been run with the new prompts.

## Open problems
Choice of build model waits for a side by side comparison, which needs API credit. An Enterprise customer billed by hand needs custom_data.user_id on the Paddle transaction, or the webhook cannot match the account.
