# LATEST PHASE: 34 and 35, mobile passkeys and mobile app accounts (2027-01-01)

## 34: passkeys in the Synkrave mobile app
Sign-in button and an Account section (react-native-passkey). The backend accepts the native app with rpID synkrave.com. The website serves /.well-known/assetlinks.json and apple-app-site-association once configured.

Owner, after the first app build: set ANDROID_CERT_SHA256 and APPLE_TEAM_ID (web), PASSKEY_ANDROID_ORIGINS (backend). https://synkrave.com/.well-known/ must answer WITHOUT redirecting to www, or phones refuse. Needs a real app build; Expo Go cannot run it.

## 35: real sign-in in generated mobile apps
Only for "website and app" builds with accounts: a My account screen that uses the generated website (same database). The website gains the Better Auth bearer plugin. The customer sets EXPO_PUBLIC_API_URL. A mobile app built alone keeps the demo sign-in.

No new SQL (phase 32 SQL is still needed).

## Tested
Syntax parse. CI for phase 33 passed (owner).

## NOT tested
CI for this code, typecheck, any app build, a passkey on a phone, a generated app against its website.
