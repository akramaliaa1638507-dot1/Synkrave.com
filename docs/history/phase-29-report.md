# LATEST PHASE: 29, part A: real sign-in in generated websites (2026-12-31)

## Built
A website whose spec needs accounts now gets, written by Synkrave: sign-up and sign-in (Better Auth), saved records per person (Neon Postgres, one "records" table), a /my-account page, database/schema.sql, .env.example and setup steps in its README. Chat fixes cannot change these files. Sites without accounts are unchanged. The mobile app generator is unchanged (demo sign-in).

No new SQL for Synkrave's own database. Includes phases 23 to 28.

## The customer does
Vercel Storage: add Neon. Run database/schema.sql. Set BETTER_AUTH_SECRET. Deploy.

## Tested
Syntax parse of the backend and of the generated files.

## NOT tested
CI, typecheck, unit tests, npm install or build of a generated site, sign-up against Neon. better-auth is now ^1.7.16 or newer (29.1: older versions have known security holes). The pg version is from memory.

## Open problems
No email confirmation or password reset. Sign-in rate limiting is per server instance. The other pages still show sample data. Do not tell customers this is ready until one generated site has been built and tried.
