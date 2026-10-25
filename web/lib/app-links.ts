/**
 * Where the signed-in screens send people for pages this app does not have yet. The Plans page and
 * the Admin panel are not built here, so for now they open the live site's pages (same addresses
 * after cutover, when this app replaces it). The live site keeps its own session, so a person may
 * be asked to sign in there once.
 */
export const APP_LINKS = {
  plans: "https://www.synkrave.com/plans",
  admin: "https://www.synkrave.com/admin",
} as const;
