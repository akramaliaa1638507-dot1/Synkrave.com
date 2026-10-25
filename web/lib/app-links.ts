/**
 * Where the signed-in screens send people. The Account, Plans and Projects pages are not built in
 * this app yet, so for now they open the live site's pages (same addresses after cutover, when this
 * app replaces it). The live site keeps its own session, so a person may be asked to sign in there once.
 */
export const APP_LINKS = {
  account: "https://www.synkrave.com/account",
  plans: "https://www.synkrave.com/plans",
  projects: "https://www.synkrave.com/projects",
} as const;
