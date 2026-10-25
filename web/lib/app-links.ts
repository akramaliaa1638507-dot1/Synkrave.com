/**
 * Where the signed-in header sends people. The Account page is not built in this app yet, so for
 * now it opens the live site's page (same address after cutover, when this app replaces it).
 * The live site keeps its own session, so a person may be asked to sign in there once.
 */
export const APP_LINKS = {
  account: "https://www.synkrave.com/account",
} as const;
