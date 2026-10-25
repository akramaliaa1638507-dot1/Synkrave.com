/**
 * Where the signed-in screens send people. The Plans page lives in this app now. Only the Admin
 * panel is still on the live site (the admin screens are not built here yet); it opens that site's
 * page, which keeps its own session, so a person may be asked to sign in there once. After
 * cutover this app replaces that site and the address stays the same.
 */
export const APP_LINKS = {
  plans: "/plans",
  admin: "https://www.synkrave.com/admin",
} as const;
