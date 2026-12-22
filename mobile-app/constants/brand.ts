/**
 * Brand and contact details used across the app.
 * Where mail sent to the support address ends up is handled outside the app, by the domain's email routing.
 */
export const BRAND = {
  name: "Synkrave",
  domain: "https://www.synkrave.com",
  supportEmail: "support@synkrave.com",
  termsUrl: "https://www.synkrave.com/terms.html",
  privacyUrl: "https://www.synkrave.com/privacy.html",
} as const;

/** A mailto: link addressed to support with a prefilled subject. */
export function supportMailto(subject: string): string {
  return `mailto:${BRAND.supportEmail}?subject=${encodeURIComponent(subject)}`;
}
