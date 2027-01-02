/** Public address of the site. Set NEXT_PUBLIC_SITE_URL in Vercel to override it (no trailing slash). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.synkrave.com").trim().replace(/\/+$/, "");

export const SITE_DESCRIPTION = "Turn a prompt into a blueprint for a website, mobile app, AI agent or automation. Paid plans can also build starter code (beta).";
