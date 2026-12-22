import { ENV, getEnv } from "../config/env";
import { HttpError } from "./http";

/**
 * Transactional email through Resend's HTTP API. Uses the built-in fetch, so there is no
 * extra dependency to bundle for Vercel.
 *
 * Outside production, when RESEND_API_KEY or EMAIL_FROM is missing, the message is printed
 * to the server console instead of sent, so the reset flow can be tried locally.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const SEND_TIMEOUT_MS = 8000;

function isConfigured(): boolean {
  const { RESEND_API_KEY, EMAIL_FROM } = getEnv();
  return RESEND_API_KEY !== undefined && EMAIL_FROM !== undefined;
}

/** Throws a 503 in production when email is not configured. Call it before touching the database. */
export function assertMailConfigured(): void {
  if (!isConfigured() && ENV.isProd) {
    throw new HttpError(503, "email_not_configured", "Password reset is temporarily unavailable. Please contact support.");
  }
}

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = getEnv();

  if (RESEND_API_KEY === undefined || EMAIL_FROM === undefined) {
    if (ENV.isProd) {
      throw new Error("Email provider is not configured");
    }
    console.warn(
      `[mailer] RESEND_API_KEY or EMAIL_FROM is not set, so nothing was sent.\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`,
    );
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    // Status only. The response body can echo the recipient address.
    throw new Error(`Email provider rejected the message (status ${response.status})`);
  }
}

/** Absolute address of the logo for emails. Email clients need a public URL, not a relative path. */
function logoUrl(): string {
  const base = (getEnv().FRONTEND_URL ?? "https://www.synkrave.com").replace(/\/+$/, "");
  return `${base}/logo-mark.png`;
}

/** `code` is digits only and `ttlMinutes` is a number, so nothing here needs HTML escaping. */
export function buildPasswordResetEmail(code: string, ttlMinutes: number): { subject: string; html: string; text: string } {
  const subject = `${code} is your Synkrave password reset code`;

  const text = [
    "Reset your Synkrave password",
    "",
    `Your verification code is: ${code}`,
    "",
    `It expires in ${ttlMinutes} minutes and can only be used once.`,
    "",
    "If you did not ask to reset your password, you can ignore this email. Your password has not been changed.",
    "Need help? Contact hello@synkrave.com.",
    "Do not share this code with anyone, including Synkrave staff.",
  ].join("\n");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#0a0e17;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0e17;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#0f141e;border:1px solid #1e293b;border-radius:20px;">
            <tr>
              <td style="padding:32px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">
                <div style="font-size:13px;font-weight:700;letter-spacing:3px;color:#6ce6f7;">SYNKRAVE</div>
                <img src="${logoUrl()}" width="40" height="40" alt="Synkrave" style="display:block;border:0;margin-bottom:12px;" />
                <h1 style="margin:16px 0 8px 0;font-size:24px;line-height:32px;color:#ffffff;">Reset your password</h1>
                <p style="margin:0 0 24px 0;font-size:16px;line-height:24px;color:#94a3b8;">
                  Enter this code on the Synkrave website or app to choose a new password.
                </p>
                <div style="background:#1a1f2c;border:1px solid #273246;border-radius:14px;padding:18px 0;text-align:center;font-size:36px;font-weight:800;letter-spacing:10px;color:#6ce6f7;font-family:'SFMono-Regular',Menlo,Consolas,monospace;">
                  ${code}
                </div>
                <p style="margin:24px 0 0 0;font-size:14px;line-height:22px;color:#94a3b8;">
                  This code expires in ${ttlMinutes} minutes and can only be used once.
                </p>
                <p style="margin:12px 0 0 0;font-size:14px;line-height:22px;color:#64748b;">
                  If you did not ask to reset your password, ignore this email. Your password has not been changed.
                  Do not share this code with anyone, including Synkrave staff.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export function buildEmailVerificationEmail(code: string, ttlMinutes: number): { subject: string; html: string; text: string } {
  const text = [
    "Confirm your Synkrave email",
    "",
    `Your verification code is: ${code}`,
    "",
    `It expires in ${ttlMinutes} minutes and can only be used once.`,
    "If you did not create a Synkrave account, you can ignore this email.",
  ].join("\n");
  return { subject: `${code} is your Synkrave email code`, text, html: `<p>${text.replace(/\n/g, "<br />")}</p>` };
}
