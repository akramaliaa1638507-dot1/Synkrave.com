/** Public address of the site. Set NEXT_PUBLIC_SITE_URL in Vercel to override it (no trailing slash). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.synkrave.com").trim().replace(/\/+$/, "");

export const SITE_DESCRIPTION = "Turn a prompt into a blueprint for a website, a mobile app, an automation or an AI agent.";
