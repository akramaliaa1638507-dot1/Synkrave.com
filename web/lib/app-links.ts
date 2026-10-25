/**
 * Where the signed-in screens send people. The Account and Plans pages, and a single project's
 * page, are not built in this app yet, so for now they open the live site's pages (same addresses
 * after cutover, when this app replaces it). The live site keeps its own session, so a person may
 * be asked to sign in there once.
 */
export const APP_LINKS = {
  account: "https://www.synkrave.com/account",
  plans: "https://www.synkrave.com/plans",
  projectPage: (projectId: string) => `https://www.synkrave.com/project/${encodeURIComponent(projectId)}`,
} as const;
