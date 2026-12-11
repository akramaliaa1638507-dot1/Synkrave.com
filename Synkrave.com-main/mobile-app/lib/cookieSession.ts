import { Platform } from "react-native";

/**
 * Cookie sign-in switch.
 *
 * On the web the session lives in an HttpOnly cookie that the server sets, so no script on the
 * page can read it and nothing is kept in localStorage. This works because, on the live site,
 * the browser calls /api on its own address (mobile-app/vercel.json rewrites it to the backend), so
 * the cookie belongs to the page's own origin.
 *
 * It is on only for web builds that call /api on their own address. Native apps keep the Bearer
 * token. A web build whose EXPO_PUBLIC_API_URL points at another origin also keeps the Bearer
 * token, because a browser would not send a cookie across origins. The address rule below must
 * stay in step with resolveApiUrl in lib/api.ts and resolveBaseUrl in lib/authedFetch.ts.
 */
function usesOwnOrigin(): boolean {
  if (Platform.OS !== "web") return false;
  const fromEnv = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const isBareOrigin = /^https?:\/\/[^/\s]+$/i.test(fromEnv);
  const isVercelHomepage = /^https?:\/\/(www\.)?vercel\.(app|com)$/i.test(fromEnv);
  return !(isBareOrigin && !isVercelHomepage);
}

export const COOKIE_SESSION: boolean = usesOwnOrigin();

/** Tells the server this is the web app, so sign-in answers with a cookie instead of a token. */
export const WEB_CLIENT_HEADER = "X-Synkrave-Client";
