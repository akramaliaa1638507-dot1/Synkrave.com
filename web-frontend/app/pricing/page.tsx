import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Pricing" };

/** Public price list (no sign-in). Keep in step with backend/src/config/plans.ts. */
const PLANS = [
  { name: "Free", price: "$0", detail: "1 free blueprint, one time, with ZIP download" },
  { name: "Starter", price: "$9 / month or $90 / year", detail: "300 credits per month" },
  { name: "Pro", price: "$29 / month or $290 / year", detail: "1,200 credits per month" },
  { name: "Elite", price: "$79 / month or $790 / year", detail: "4,000 credits per month" },
  { name: "Enterprise", price: "Contact sales", detail: "Custom, arranged with our team: hello@synkrave.com" },
];

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-5 py-8">
      <Link href="/" className="text-brand hover:underline">
        &larr; Back to Synkrave
      </Link>
      <h1 className="text-3xl font-bold">Pricing</h1>
      <p>Synkrave is an AI tool that turns your description into app blueprints and code. Generations and edits use credits.</p>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-xl font-bold">What every paid plan includes</h2>
        <ul className="list-disc pl-5">
          <li>Blueprints for websites, web platforms, mobile apps, AI agents and automations</li>
          <li>Changes in plain language, and reading photos of your sketches</li>
          <li>Starter code for a website, mobile app, AI agent or automation (beta, review it before use)</li>
          <li>ZIP download. Blueprints push to GitHub or Bitbucket, built code to GitHub. Deploy to your own Vercel account</li>
          <li>Voice input in English, Urdu and Hindi</li>
        </ul>
        <p className="text-muted-foreground">
          Paid plans differ mainly in how many credits they give each month. Starter also offers the lightest AI model.
        </p>
      </section>
      {PLANS.map((plan) => (
        <section key={plan.name} className="rounded-xl border bg-card p-4">
          <h2 className="text-xl font-bold">{plan.name}</h2>
          <p className="text-lg">{plan.price}</p>
          <p className="text-muted-foreground">{plan.detail}</p>
        </section>
      ))}
      <p className="text-sm text-muted-foreground">
        Yearly plans receive 12 months of credits at once. Credits expire after 365 days. Paid plans renew until cancelled. Payments are
        handled by Paddle.{" "}
        <Link href="/terms" className="text-brand">
          Terms
        </Link>{" "}
        ·{" "}
        <Link href="/privacy" className="text-brand">
          Privacy
        </Link>{" "}
        ·{" "}
        <Link href="/refunds" className="text-brand">
          Refunds
        </Link>
      </p>
    </main>
  );
}
