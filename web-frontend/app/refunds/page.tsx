import type { Metadata } from "next";
import { LegalPage, MailLink, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Refund Policy" };

export default function Page() {
  return (
    <LegalPage
      title="Refund Policy"
      updated="26 December 2026"
      note="Payments are handled by Paddle, our merchant of record."
      other={{ href: "/terms", label: "Terms of Service" }}
    >
      <Section title="Refunds">
        <p>
          Your first paid purchase can be refunded in full within 14 days, no reason needed. Email <MailLink /> or ask Paddle at paddle.net.
          Later payments and renewals are reviewed case by case if you ask within 14 days of the charge.
        </p>
        <p>Unused credits from a refunded payment are removed. Your rights under consumer law are not affected.</p>
      </Section>
      <Section title="Cancelling">
        <p>
          You can cancel at any time by emailing us or through the link in your Paddle receipt. Cancelling stops the next renewal, and you
          keep paid access until the end of the period you already paid for.
        </p>
      </Section>
    </LegalPage>
  );
}
