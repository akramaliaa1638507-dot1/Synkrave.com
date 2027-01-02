import type { Metadata } from "next";
import { LegalPage, MailLink, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Refund Policy" };

export default function Page() {
  return (
    <LegalPage
      title="Refund Policy"
      updated="31 December 2026"
      note="Payments are handled by Paddle, our merchant of record."
      other={{ href: "/terms", label: "Terms of Service" }}
    >
      <Section title="Refunds">
        <p>
          If you ask within 14 days of a charge, we refund the part of that payment that matches the credits you have not used. If you have
          used none, you get the full amount. For example, if you used 70% of the credits from a payment, 30% of it is refunded. Email{" "}
          <MailLink /> or ask Paddle at paddle.net.
        </p>
        <p>Unused credits from a refunded payment are removed. Your rights under consumer law are not affected.</p>
      </Section>
      <Section title="Cancelling">
        <p>
          You can cancel at any time from the Account screen, by emailing us, or through the link in your Paddle receipt. Cancelling stops
          the next renewal, and you keep paid access until the end of the period you already paid for.
        </p>
      </Section>
    </LegalPage>
  );
}
