import {
  ArrowRight,
  Check,
  ChevronDown,
  Cpu,
  Download,
  GitBranch,
  Globe,
  Layers,
  Mic,
  Pencil,
  Repeat,
  Rocket,
  Smartphone,
} from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/app/brand-mark";
import { BRAND } from "@/lib/brand";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/site";

/*
 * The public landing page. A server component: no state, no effects, so the full text is in the
 * HTML that crawlers and link previews receive. It uses only the colour tokens from globals.css.
 *
 * Plan numbers below are copied from backend/src/config/plans.ts. The backend is the only
 * authority on prices and credits, so change them there first and then here.
 */

const PRIMARY_BUTTON =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring";
const OUTLINE_BUTTON =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border px-5 text-sm font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";
const QUIET_LINK =
  "inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const STEPS = [
  {
    title: "Describe it",
    text: "Type a few lines about what you want to build, or speak them. Voice input works in several languages, including English, Urdu and Hindi.",
  },
  {
    title: "Get a blueprint",
    text: "Synkrave turns your prompt into a structured plan: pages and sections, screens and data, triggers and steps, or the role and tools of an agent.",
  },
  {
    title: "Change it, then take it",
    text: "Ask for changes in plain language. When it looks right, download the files or push them to your own GitHub or Bitbucket.",
  },
] as const;

const KINDS = [
  { icon: Globe, title: "Website", text: "Pages, sections, forms and a content plan for a public website." },
  { icon: Smartphone, title: "Mobile app", text: "Screens, data and API routes for a React Native (Expo) app with a Node.js Express backend." },
  { icon: Layers, title: "Website and app", text: "A Next.js website and a React Native app that share one Node.js Express backend." },
  { icon: Repeat, title: "Automation", text: "Triggers, steps, apps and error handling for a workflow that runs by itself." },
  { icon: Cpu, title: "AI agent", text: "Role, tools, guardrails and handoffs for an AI assistant." },
] as const;

const FEATURES = [
  { icon: Mic, title: "Voice input", text: "Speak your idea instead of typing it. It uses your browser's speech recognition." },
  { icon: Pencil, title: "Plain-language edits", text: "Tell Synkrave what to change and it updates the blueprint. Edits use credits based on their size." },
  { icon: Download, title: "Files and ZIP export", text: "Every blueprint turns into a set of files you can download." },
  { icon: GitBranch, title: "GitHub and Bitbucket", text: "Connect your own account with a token and push the files to a repository." },
  { icon: Rocket, title: "Website previews on Vercel", text: "Deploy a website blueprint as a preview to your own Vercel account." },
] as const;

const PLAN_LIST = [
  { name: "Free", price: "$0", period: "one time", line: "1 free blueprint", extra: "Try any template." },
  { name: "Starter", price: "$9", period: "per month", line: "300 credits per month", extra: "Usable across every template." },
  { name: "Pro", price: "$29", period: "per month", line: "1,200 credits per month", extra: "Usable across every template." },
  { name: "Elite", price: "$79", period: "per month", line: "4,000 credits per month", extra: "Priority queue." },
  { name: "Enterprise", price: "$299", period: "per month", line: "25,000 credits per month", extra: "For teams and high-volume use." },
] as const;

const FAQ = [
  {
    q: "What is a blueprint?",
    a: "A structured plan for something you want to build. It is not a finished product. For a website it lists pages, sections, forms and a content plan. For an automation it lists triggers, steps and error handling.",
  },
  {
    q: "How do credits work?",
    a: "Each generation or edit uses credits based on its size, so a small change costs less than a large blueprint. Paid plans add credits every month. Your remaining credits are always shown in the app.",
  },
  {
    q: "Is there a free plan?",
    a: "Yes. Every account gets one free blueprint with any template. It is a one-time gift and does not renew.",
  },
  {
    q: "Can I use my blueprint outside Synkrave?",
    a: "Yes. You can download the files, or push them to a repository in your own GitHub or Bitbucket account.",
  },
  {
    q: "Who do I contact for help?",
    a: `Write to ${BRAND.supportEmail}.`,
  },
] as const;

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: BRAND.name,
      url: SITE_URL,
      logo: `${SITE_URL}/logo-mark.png`,
    },
    {
      "@type": "SoftwareApplication",
      name: BRAND.name,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      offers: PLAN_LIST.map((plan) => ({
        "@type": "Offer",
        name: plan.name,
        price: plan.price.replace("$", ""),
        priceCurrency: "USD",
      })),
    },
  ],
};

export function Landing() {
  const jsonLd = JSON.stringify(JSON_LD).replace(/</g, "\\u003c");

  return (
    <div className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-5">
          <Link href="/" aria-label="Synkrave home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <BrandMark size="sm" />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <a href="#how-it-works" className={`${QUIET_LINK} hidden sm:inline-flex`}>
              How it works
            </a>
            <a href="#pricing" className={`${QUIET_LINK} hidden sm:inline-flex`}>
              Pricing
            </a>
            <Link href="/signin" className={QUIET_LINK}>
              Sign in
            </Link>
            <Link href="/signin" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring">
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto w-full max-w-5xl px-5 pt-14 pb-16 sm:pt-24 sm:pb-24">
          <h1 className="max-w-3xl text-[34px] leading-[1.1] font-semibold tracking-tight text-balance sm:text-6xl">
            Describe it. Get a blueprint you can build from.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Synkrave turns a short prompt into a blueprint for a website, a mobile app, an automation or an AI agent.
            Review it, change it, then download it or push it to your own repository.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/signin" className={PRIMARY_BUTTON}>
              Start free
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <a href="#pricing" className={OUTLINE_BUTTON}>
              See pricing
            </a>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">Your first blueprint is free.</p>
        </section>

        <section id="how-it-works" className="scroll-mt-16 border-t">
          <div className="mx-auto w-full max-w-5xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">How it works</h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-xl border p-5">
                  <span className="text-sm font-medium text-brand">Step {index + 1}</span>
                  <h3 className="mt-2 text-lg font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto w-full max-w-5xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">What you can plan</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">Five kinds of blueprint, each with ready-made templates to start from.</p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {KINDS.map((kind) => (
                <li key={kind.title} className="rounded-xl border p-5">
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-accent">
                    <kind.icon aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="mt-3 text-base font-semibold tracking-tight">{kind.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{kind.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto w-full max-w-5xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">What you get</h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <li key={feature.title} className="rounded-xl border p-5">
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-accent">
                    <feature.icon aria-hidden="true" className="size-4" />
                  </span>
                  <h3 className="mt-3 text-base font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{feature.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-16 border-t">
          <div className="mx-auto w-full max-w-5xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Pricing</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">
              Plans are measured in credits. A generation or an edit uses credits based on its size.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {PLAN_LIST.map((plan) => (
                <li key={plan.name} className="flex flex-col rounded-xl border p-5">
                  <h3 className="text-base font-semibold tracking-tight">{plan.name}</h3>
                  <p className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-3xl font-semibold tracking-tight">{plan.price}</span>
                    <span className="text-sm text-muted-foreground">{plan.period}</span>
                  </p>
                  <p className="mt-4 flex items-start gap-2 text-sm">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                    {plan.line}
                  </p>
                  <p className="mt-1.5 pl-6 text-sm text-muted-foreground">{plan.extra}</p>
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <Link href="/signin" className={PRIMARY_BUTTON}>
                Start free
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto w-full max-w-3xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Questions</h2>
            <div className="mt-6 border-t">
              {FAQ.map((item) => (
                <details key={item.q} className="group border-b py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-left text-base font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto w-full max-w-5xl px-5 py-20 text-center">
            <h2 className="mx-auto max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-4xl">
              Try your first blueprint for free.
            </h2>
            <div className="mt-8 flex justify-center">
              <Link href="/signin" className={PRIMARY_BUTTON}>
                Get started
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-5 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} {BRAND.name}</p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={BRAND.termsUrl} className="transition-colors hover:text-foreground">
              Terms
            </Link>
            <Link href={BRAND.privacyUrl} className="transition-colors hover:text-foreground">
              Privacy
            </Link>
            <a href={`mailto:${BRAND.supportEmail}`} className="transition-colors hover:text-foreground">
              {BRAND.supportEmail}
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
