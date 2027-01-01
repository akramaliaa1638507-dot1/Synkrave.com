# LATEST PHASE: 36, password reset in generated websites (2027-01-01)

## Built
Generated websites with accounts get "Forgot password?", a /reset-password page and reset emails through Resend (no new package). Other sessions end on reset. The mobile app of a website and app build uses the website's page. Upload command rule added to the brief.

The customer sets BETTER_AUTH_URL, RESEND_API_KEY, EMAIL_FROM. No SQL for Synkrave.

## Tested
Syntax parse.

## NOT tested
CI, build of a generated site, a real email. Better Auth method names are from its documentation as remembered.
