import type { NextConfig } from "next";

/**
 * Where /api/* is forwarded. Read when `next build` / `next dev` starts, so changing BACKEND_URL
 * in Vercel needs a redeploy. The default is the current backend project (the same address the
 * Expo site's vercel.json rewrites to today).
 */
function backendOrigin(): string {
  const raw = (process.env.BACKEND_URL ?? "https://synkrave-backend-engine.vercel.app").trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`BACKEND_URL is not a valid URL: ${raw}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("BACKEND_URL must start with https:// (or http:// for local development).");
  }
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error("BACKEND_URL must be a bare origin such as https://example.vercel.app, with no path.");
  }
  return url.origin;
}

const backend = backendOrigin();

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,

  /**
   * /api/* is not a Next.js route. There is deliberately no app/api folder and no middleware
   * or proxy.ts: the browser calls /api on this site's own address, the request is forwarded to
   * the backend, and the backend's Set-Cookie comes back as a cookie of this site. beforeFiles
   * runs before any page or file lookup, so nothing in this app can shadow an API path.
   */
  async rewrites() {
    return {
      beforeFiles: [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
      afterFiles: [],
      fallback: [],
    };
  },

  /**
   * The old Expo site served terms.html and privacy.html. Links to those addresses (Google sign-in
   * screen, emails, shared links) keep working by sending people to the new pages.
   */
  async redirects() {
    return [
      { source: "/terms.html", destination: "/terms", permanent: true },
      { source: "/privacy.html", destination: "/privacy", permanent: true },
    ];
  },

  /**
   * Basic hardening for pages. Not applied to /api, whose headers come from the backend.
   * microphone=(self) lets this site (and only this site) ask for the microphone, which speech-to-text needs.
   */
  async headers() {
    return [
      {
        source: "/((?!api/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
