import type { Metadata } from "next";
import { LegalPage, List, MailLink, Section } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Synkrave collects, uses and protects your data.",
};

export default function Page() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="31 December 2026"
      note="Synkrave turns a written description into a build-ready blueprint you can export. Paid plans can also build a working project from it. This page explains what personal data we handle to do that, who we share it with, and the choices you have."
      other={{ href: "/terms", label: "Terms of Service" }}
    >
      <Section title="1. Who we are">
        <p>
          Synkrave is operated by Muhammad Akram, based in Pakistan. For anything in this policy, write to <MailLink />.
        </p>
      </Section>

      <Section title="2. What we collect">
        <List>
          <li>
            <strong>Account details:</strong> your email address, an optional display name, and either a password (stored only as a one-way
            hash, never in readable form) or the ID of your Google account if you sign in with Google. We also record when you last signed
            in and failed sign-in attempts, to protect accounts from guessing attacks.
          </li>
          <li>
            <strong>Session details:</strong> each time you sign in we store the IP address and browser or device information (user agent)
            of that session, for security.
          </li>
          <li>
            <strong>Your content:</strong> the descriptions (prompts) you submit, the blueprints and projects generated from them, edit and
            export history, and how many generation credits you have used.
          </li>
          <li>
            <strong>Photos you attach:</strong> on paid plans you can attach up to three photos (for example a sketch of an app) so the AI
            can read them into text. We use a photo only for that and do not store it: it exists in your browser and in the request that
            carries it, and is gone once the AI has answered. Your browser shrinks each photo first, which also removes hidden data such as
            where it was taken. We keep the text the AI wrote from the photos, like any other prompt, and a record that a read happened
            (when, which plan, how many credits it cost), but never the photos themselves.
          </li>
          <li>
            <strong>Billing details:</strong> payments are handled by Paddle. We receive your plan, subscription status and related
            identifiers. We do not receive or store your full card number.
          </li>
          <li>
            <strong>Optional connections:</strong> if you connect GitHub, Bitbucket or Vercel, we store the access token you provide,
            encrypted, and use it only to carry out actions you ask for, such as pushing a project or deploying it. You can disconnect at
            any time.
          </li>
          <li>
            <strong>Feedback:</strong> anything you send us through the in-app feedback form (a rating from 1 to 5 and an optional comment,
            together with your plan at the time) or by email to support. Our administrators can see feedback together with the email address
            of your account while the account exists.
          </li>
          <li>
            <strong>Project builds:</strong> if you use project builds (paid plans), we store the build description made from your prompt,
            the generated code files, your change requests and their history, and the size and cost of each AI call.
          </li>
        </List>
        <p>
          If you add a passkey, we store its public key and when it was used. Your fingerprint, face or screen lock stays on your device and
          is never sent to us.
        </p>
      </Section>

      <Section title="3. How we use it">
        <List>
          <li>To run the service: sign you in, generate and store your blueprints, apply your plan limits and process exports.</li>
          <li>To take payment and manage your subscription.</li>
          <li>To send emails you need, such as password-reset codes.</li>
          <li>To keep the service secure and to investigate abuse.</li>
          <li>To respond to your questions and feedback.</li>
        </List>
        <p>We do not sell your personal data, and we do not use advertising or analytics trackers on the Synkrave site.</p>
      </Section>

      <Section title="4. Who we share it with">
        <p>We use these service providers to operate Synkrave. Each receives only what it needs for its job:</p>
        <List>
          <li>
            <strong>Anthropic:</strong> the text of your prompts, and any photos you attach, is sent to the AI model to produce your
            blueprint or to read your photos. We may add other model providers in future and will update this page when we do.
          </li>
          <li>
            <strong>Google:</strong> sign-in with Google.
          </li>
          <li>
            <strong>Paddle:</strong> payments, subscriptions and tax handling.
          </li>
          <li>
            <strong>Resend:</strong> delivery of account emails.
          </li>
          <li>
            <strong>Vercel:</strong> hosting of the website and API.
          </li>
          <li>
            <strong>Neon:</strong> our database.
          </li>
          <li>
            <strong>Sentry:</strong> error reports, so we can find and fix faults. Reports describe the fault and the page where it
            happened. We set it up not to send personal details, page contents or cookies.
          </li>
          <li>
            <strong>GitHub, Bitbucket and Vercel (your own accounts):</strong> only if you connect them and ask us to push or deploy a
            project.
          </li>
          <li>
            <strong>Inngest:</strong> runs the background jobs that build projects. It receives job identifiers, progress and error
            summaries.
          </li>
          <li>
            <strong>OpenAI:</strong> receives a short voice recording only when your phone&apos;s own voice typing does not work and you use
            voice typing anyway. It turns the recording into text. We do not store the recording.
          </li>
        </List>
        <p>We may also disclose information if the law requires it or to protect our rights and users.</p>
      </Section>

      <Section title="5. AI processing">
        <p>
          Anything you type into a prompt is sent to the AI provider to generate a response. Please do not include passwords, secret keys or
          other people&apos;s personal data in prompts. Providers handle data under their own policies, which we encourage you to read.
        </p>
        <p>
          Attached photos are sent to the AI provider once, so it can read them into text. We do not save the photos on our servers. The
          provider handles photos under its own policy, and we cannot promise how long it keeps them, so please do not attach photos of
          people, ID documents, screens showing passwords or keys, or anything private. The text the AI reads from your photos is shown to
          you first and is kept like any other prompt once you generate.
        </p>
        <p>
          For project builds and change requests, your description and the generated files needed for the task are sent to the AI provider.
        </p>
        <p>
          If voice typing falls back to our server, the recording is sent to OpenAI to be turned into text. We keep only the text you then
          see in the prompt box.
        </p>
      </Section>

      <Section title="6. Storage and your sign-in on your device">
        <p>
          To keep you signed in, the website stores a sign-in cookie in your browser. The cookie is marked HttpOnly, so scripts on the page
          cannot read it, and it is removed when you sign out. We do not use advertising cookies.
        </p>
      </Section>

      <Section title="7. How long we keep data">
        <p>
          We keep your data while your account exists. You can permanently delete your account from the Account screen in the app. That
          removes your account and the data linked to it, including projects, generation history, sessions, connections, subscription
          records, credit records and export history. If you are on a paid plan, you need to cancel it and let the paid period end before
          you can delete the account. Feedback you sent may be kept with your identity removed. Records of actions an administrator takes on
          an account, such as changing a plan or disabling access, are kept for security and accountability. They include the email
          addresses of the administrator and the affected account and the administrator&apos;s IP address, and they are not removed when you
          delete your account. Paddle may keep payment records as required by tax and accounting law. Copies in backups or logs may persist
          for a limited time after deletion.
        </p>
        <p>
          Build descriptions, generated files and change history are also removed when you delete your account. Copies you pushed to GitHub
          or deployed to Vercel stay in your own accounts until you remove them.
        </p>
      </Section>

      <Section title="8. Security">
        <p>
          Connections to Synkrave use HTTPS, passwords are hashed, and third-party access tokens are encrypted. No online service is
          perfectly secure, so we cannot guarantee absolute security.
        </p>
      </Section>

      <Section title="9. Your choices and rights">
        <p>
          You can ask us to give you a copy of your data, correct it, or delete it. You can delete your account yourself as described above,
          or email us. We aim to reply within 30 days. If you live somewhere with data protection laws that give you additional rights, such
          as the EU or UK, we will honour those rights as they apply to you.
        </p>
      </Section>

      <Section title="10. Children">
        <p>
          Synkrave is not intended for anyone under 18. If you believe a child has given us personal data, email us and we will delete it.
        </p>
      </Section>

      <Section title="11. International processing">
        <p>Our providers run services in several countries, so your data may be processed outside Pakistan and outside your own country.</p>
      </Section>

      <Section title="12. Changes to this policy">
        <p>
          If we change this policy, we will update the date at the top. For significant changes we will make reasonable efforts to let you
          know, for example by email or an in-app notice.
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
