import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, List, MailLink, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Terms of Service | Synkrave",
  description: "The terms that apply when you use Synkrave.",
};

export default function Page() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="30 December 2026"
      note="By creating an account or using Synkrave, you agree to these terms. If you do not agree, please do not use the service."
      other={{ href: "/privacy", label: "Privacy Policy" }}
    >
      <Section title="1. Who we are">
        <p>
          Synkrave is operated by Muhammad Akram, based in Pakistan (&quot;we&quot;, &quot;us&quot;). Contact: <MailLink />. Our{" "}
          <Link href="/privacy" className="text-brand hover:underline">
            Privacy Policy
          </Link>{" "}
          explains how we handle your data and is part of these terms.
        </p>
      </Section>

      <Section title="2. The service">
        <p>
          Synkrave is an AI tool that turns a written description into a blueprint (a structured plan) that you can review, edit, and
          export. It can also push a project to GitHub or Bitbucket or deploy it to Vercel if you connect those accounts. The service is in
          beta. Features, limits and prices may change, and parts of it may be unavailable from time to time.
        </p>
        <p>
          Paid plans may also build project code (website, mobile app, AI agent or automation) from a description, ask for changes, and
          export or deploy it, where that feature is available.
        </p>
      </Section>

      <Section title="3. Your account">
        <List>
          <li>You must be at least 18 years old.</li>
          <li>Give us accurate information and keep your sign-in details secure. You are responsible for activity on your account.</li>
          <li>You may not share an account in a way that avoids plan limits.</li>
        </List>
      </Section>

      <Section title="4. Plans, credits and payment">
        <List>
          <li>The Free plan includes one successful generation per account, for the life of the account.</li>
          <li>
            Paid plans give you a number of generation credits as shown on the Plans screen and at checkout. Credits granted with a paid
            purchase expire 365 days after they are issued.
          </li>
          <li>
            Reading attached photos (paid plans only) uses credits, based on the real cost of the read and at least one credit. The credits
            are used when the AI has read the photos, and nothing is charged if the read fails. Generating the blueprint afterwards uses
            credits as usual.
          </li>
          <li>
            Prices are shown at checkout. Payments, subscriptions and taxes are handled by Paddle, which acts as our merchant of record.
          </li>
          <li>
            Subscriptions renew automatically until you cancel. Cancelling stops the next renewal, and you keep your paid access until the
            end of the period you already paid for.
          </li>
          <li>
            Refunds: your first paid purchase can be refunded in full within 14 days. Later payments are reviewed case by case. See our{" "}
            <a href="/refunds" className="text-brand hover:underline">
              Refund Policy
            </a>
            .
          </li>
          <li>
            Project builds: where a build or change request uses credits, the maximum is reserved when it starts and settled to the actual
            cost when it ends. A failed build is refunded in full, and so is a change request that produces nothing usable.
          </li>
        </List>
      </Section>

      <Section title="5. Your content and the output">
        <p>
          You keep ownership of the descriptions you submit and, as between you and us, the blueprints and files generated for you. You give
          us permission to store and process your content, and to send your prompts and any photos you attach to our AI provider, only as
          needed to run the service for you.
        </p>
        <p>
          Output from AI can be wrong, incomplete, or similar to output produced for other people. Always review it before using it in a
          real system, especially for anything involving security, money or personal data. You are responsible for how you use it.
        </p>
        <p>
          Generated code may contain errors or security gaps and is not tested on your behalf in a running system. You are responsible for
          reviewing, testing and running it, for your own accounts and keys, and for any charges those providers make.
        </p>
      </Section>

      <Section title="6. Acceptable use">
        <p>You agree not to:</p>
        <List>
          <li>break the law or use Synkrave to create content that infringes someone else&apos;s rights;</li>
          <li>try to get around plan limits, credits or security controls;</li>
          <li>attack, overload, scrape or reverse engineer the service, or probe it for weaknesses without our written permission;</li>
          <li>submit other people&apos;s personal data, secrets or credentials in prompts or photos without the right to do so;</li>
          <li>attach photos you have no right to use, or photos that show other people&apos;s private information;</li>
          <li>use the service to build malware or to harm others.</li>
        </List>
      </Section>

      <Section title="7. Third-party services">
        <p>
          Sign-in with Google, payments, GitHub, Bitbucket, Vercel and AI model providers are run by other companies under their own terms.
          We are not responsible for them.
        </p>
      </Section>

      <Section title="8. No warranty">
        <p>
          Synkrave is provided &quot;as is&quot; and &quot;as available&quot;. To the extent the law allows, we do not promise that it will
          be uninterrupted, error-free, or fit for a particular purpose.
        </p>
      </Section>

      <Section title="9. Limit of liability">
        <p>
          To the extent the law allows, we are not liable for indirect or consequential losses, lost profits, or lost data. Our total
          liability for any claim relating to the service is limited to the amount you paid us in the 12 months before the claim arose.
          Nothing in these terms limits liability that cannot be limited by law.
        </p>
      </Section>

      <Section title="10. Ending your use">
        <p>
          You can stop using Synkrave at any time and delete your account from the Account screen. If you are on a paid plan, you need to
          cancel it and let the paid period end first. We may suspend or close an account that breaks these terms or puts the service or
          other users at risk.
        </p>
      </Section>

      <Section title="11. Changes to these terms">
        <p>
          We may update these terms. We will change the date at the top and, for significant changes, make reasonable efforts to tell you.
          If you keep using Synkrave after a change takes effect, you accept the updated terms.
        </p>
      </Section>

      <Section title="12. Governing law">
        <p>
          These terms are governed by the laws of Pakistan, and the courts of Pakistan have jurisdiction over any dispute, without limiting
          any rights you have under mandatory consumer law where you live.
        </p>
      </Section>

      <Section title="13. Contact">
        <p>
          Muhammad Akram, Pakistan
          <br />
          <MailLink />
        </p>
      </Section>
    </LegalPage>
  );
}
