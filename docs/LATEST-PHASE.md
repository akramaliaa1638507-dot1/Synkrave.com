# LATEST PHASE: 38, passkeys in the menu, Google accounts (2027-01-01)

## Built
Passkeys moved from Account to the Menu (web /passkeys, mobile /passkeys). Adding one needs the current password OR a sign-in from the last 10 minutes, so Google accounts work without a password. Clearer messages.

No SQL, no new package.

## Tested
Syntax parse.

## NOT tested
CI, build, browser, a phone. The owner saw "password not correct" on the live site before this change.
