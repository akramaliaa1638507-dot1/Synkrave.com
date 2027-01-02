import {
  Monitor,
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
  "h-9 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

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
    text: "Ask for changes in plain language. When it looks right, download the files or push them to your own GitHub or Bitbucket. Paid plans can also build starter code from your description.",
  },
] as const;

const KINDS = [
  { boxes: 1, icon: Globe, title: "Website", text: "Pages, sections, forms and a content plan for a public website." },
  {
    boxes: 2,
    icon: Monitor,
    title: "Web platform",
    text: "A website where people sign in to use their own data, such as portals and member areas.",
  },
  {
    boxes: 3,
    icon: Layers,
    title: "Web and app",
    text: "A web platform with sign-in and dashboards, plus a phone app that shares the same data.",
  },
  {
    boxes: 2,
    icon: Smartphone,
    title: "Mobile app",
    text: "Screens, data and sign-in for an iPhone and Android app.",
  },
  { boxes: 1, icon: Cpu, title: "AI agent", text: "Role, tools, limits and handoffs for an AI assistant." },
  { boxes: 3, icon: Repeat, title: "Automation", text: "Triggers, steps, apps and error handling for a workflow that runs by itself." },
] as const;

const FEATURES = [
  {
    icon: Mic,
    title: "Voice input",
    text: "Speak your idea instead of typing it. If voice typing does not work on your phone, you can always type.",
  },
  {
    icon: Pencil,
    title: "Plain-language edits",
    text: "Tell Synkrave what to change and it updates the blueprint. Edits use credits based on their size.",
  },
  { icon: Download, title: "Files and ZIP export", text: "Every blueprint turns into a set of files you can download." },
  { icon: GitBranch, title: "GitHub and Bitbucket", text: "Connect your own account with a token and push the files to a repository." },
  { icon: Rocket, title: "Website previews on Vercel", text: "Deploy a website blueprint as a preview to your own Vercel account." },
] as const;

const PLAN_LIST = [
  { name: "Free", price: "$0", period: "one time", line: "1 free blueprint", extra: "Try any template." },
  { name: "Starter", price: "$9", period: "per month", line: "300 credits per month", extra: "Usable across every template." },
  { name: "Pro", price: "$29", period: "per month", line: "1,200 credits per month", extra: "Usable across every template." },
  { name: "Elite", price: "$79", period: "per month", line: "4,000 credits per month", extra: "Usable across every template." },
  {
    name: "Enterprise",
    price: "Contact sales",
    period: "",
    line: "Custom credits for teams and high-volume use",
    extra: "Talk to us about a plan that fits.",
  },
] as const;

const FAQ = [
  {
    q: "What is a blueprint?",
    a: "A structured plan for something you want to build. A blueprint is a plan, not a finished product. For a website it lists pages, sections, forms and a content plan. For an automation it lists triggers, steps and error handling.",
  },
  {
    q: "Can Synkrave write the code too?",
    a: "Paid plans can build starter code for a website, mobile app, AI agent or automation. This is in beta. Generated code can have errors or security gaps, so review and test it before real use. You run it with your own accounts and keys.",
  },
  {
    q: "How do credits work?",
    a: "Each generation, edit or build uses credits based on its size, so a small change costs less than a large blueprint. A build holds its maximum when it starts and returns what it did not use. Paid plans add credits every month. Your remaining credits are always shown in the app.",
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

const GRID_BG = {
  backgroundImage:
    "linear-gradient(rgba(34,211,238,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,.07) 1px, transparent 1px)",
  backgroundSize: "36px 36px",
} as const;

const HERO_BADGES = ["Voice input", "Urdu, Hindi and English", "ZIP, GitHub and Bitbucket"] as const;

/** A drawn example of what a blueprint holds. Illustration only: the names are made up. */
function BlueprintDiagram() {
  return (
    <div className="rounded-2xl border bg-card p-3.5">
      <div className="flex items-center justify-between px-1 pb-2.5 font-mono text-xs tracking-[0.12em] text-muted-foreground">
        <span>BLUEPRINT / SALON BOOKING</span>
        <span className="text-brand">EXAMPLE</span>
      </div>
      <svg
        viewBox="0 0 520 330"
        role="img"
        aria-label="Example blueprint: three screens, data tables, API routes and a stack"
        className="h-auto w-full"
      >
        <g fill="none" stroke="#2a3a42" strokeWidth="1.5">
          <rect x="10" y="16" width="100" height="170" rx="14" />
          <rect x="130" y="16" width="100" height="170" rx="14" />
          <rect x="250" y="16" width="100" height="170" rx="14" />
        </g>
        <g fill="#1d2a30">
          <rect x="22" y="34" width="76" height="10" rx="5" />
          <rect x="22" y="56" width="76" height="34" rx="8" />
          <rect x="22" y="98" width="76" height="34" rx="8" />
          <rect x="142" y="34" width="76" height="10" rx="5" />
          <rect x="142" y="56" width="76" height="60" rx="8" />
          <rect x="262" y="34" width="76" height="10" rx="5" />
          <rect x="262" y="56" width="76" height="34" rx="8" />
        </g>
        <g fill="#22d3ee">
          <rect x="22" y="146" width="76" height="26" rx="8" />
          <rect x="142" y="146" width="76" height="26" rx="8" />
          <rect x="262" y="146" width="76" height="26" rx="8" />
        </g>
        <g fontFamily="ui-monospace, monospace" fontSize="10" fill="#8a979e">
          <text x="10" y="205">
            HOME
          </text>
          <text x="130" y="205">
            BOOK
          </text>
          <text x="250" y="205">
            PAY
          </text>
        </g>
        <path d="M60 215v30M180 215v30M300 215v30" stroke="#22d3ee" strokeWidth="1.5" strokeDasharray="4 4" fill="none" />
        <g fill="#0d1316" stroke="#2a3a42">
          <rect x="10" y="245" width="130" height="64" rx="10" />
          <rect x="160" y="245" width="130" height="64" rx="10" />
          <rect x="370" y="60" width="140" height="120" rx="10" />
        </g>
        <g fontFamily="ui-monospace, monospace" fontSize="10" fill="#c4ccd0">
          <text x="20" y="266">
            users
          </text>
          <text x="20" y="282">
            bookings
          </text>
          <text x="20" y="298">
            services
          </text>
          <text x="170" y="266">
            POST /bookings
          </text>
          <text x="170" y="282">
            GET /slots
          </text>
          <text x="170" y="298">
            POST /pay
          </text>
          <text x="380" y="82" fill="#22d3ee">
            STACK
          </text>
          <text x="380" y="102">
            Expo app
          </text>
          <text x="380" y="118">
            Node.js API
          </text>
          <text x="380" y="134">
            PostgreSQL
          </text>
          <text x="380" y="164" fill="#22d3ee">
            EXPORT: ZIP
          </text>
        </g>
      </svg>
    </div>
  );
}

/** Tiny wireframe shown on each kind card. Purely decorative. */
function Wireframe({ boxes }: { boxes: number }) {
  return (
    <div aria-hidden="true" className="flex h-24 items-end gap-2">
      {Array.from({ length: boxes }, (_, index) => (
        <div key={index} className="flex-1 rounded-lg border bg-background p-2">
          <div className="mb-1.5 h-1.5 w-3/5 rounded-full bg-brand" />
          <div className="mb-1.5 h-1.5 rounded-full bg-accent" />
          <div className="h-1.5 rounded-full bg-accent" />
        </div>
      ))}
    </div>
  );
}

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
            <Link href="/signin" className={`${QUIET_LINK} inline-flex`}>
              Sign in
            </Link>
            <Link
              href="/signin"
              className="shrink-0 whitespace-nowrap inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="border-b" style={GRID_BG}>
          <div className="mx-auto grid w-full max-w-5xl items-center gap-8 px-5 pt-10 pb-12 lg:grid-cols-[1fr_1.05fr] lg:py-20">
            <div>
              <p className="font-mono text-xs tracking-[0.12em] text-brand">AI BLUEPRINT AND CODE BUILDER</p>
              <h1 className="mt-3 text-[34px] leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">
                Turn a rough idea into a build-ready plan.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Tell Synkrave what you want in English, Urdu or Hindi. Get the screens, data tables and API routes for a website, web
                platform, mobile app, automation or AI agent. Change it, then download it or push it to your own repository. Paid plans can
                also build starter code (beta).
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link href="/signin" className={PRIMARY_BUTTON}>
                  Plan my idea free
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
                <a href="#how-it-works" className={OUTLINE_BUTTON}>
                  See how it works
                </a>
              </div>
              <ul className="mt-5 flex flex-wrap gap-2">
                {HERO_BADGES.map((badge) => (
                  <li key={badge} className="rounded-full border bg-card px-3 py-1.5 text-[13px] text-muted-foreground">
                    {badge}
                  </li>
                ))}
              </ul>
            </div>
            <BlueprintDiagram />
          </div>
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
            <p className="mt-3 max-w-2xl text-muted-foreground">Six kinds of blueprint, each with ready-made templates to start from.</p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {KINDS.map((kind) => (
                <li key={kind.title} className="rounded-2xl border p-5">
                  <Wireframe boxes={kind.boxes} />
                  <span className="mt-4 inline-flex size-9 items-center justify-center rounded-lg bg-accent">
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
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t" style={GRID_BG}>
          <div className="mx-auto w-full max-w-5xl px-5 py-20 text-center">
            <h2 className="mx-auto max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-4xl">Your idea needs a plan.</h2>
            <p className="mt-3 text-muted-foreground">Your first blueprint is free.</p>
            <div className="mt-8 flex justify-center">
              <Link href="/signin" className={PRIMARY_BUTTON}>
                Plan my idea free
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-5 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {BRAND.name}
          </p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/pricing" className="transition-colors hover:text-foreground">
              Pricing
            </Link>
            <Link href="/refunds" className="transition-colors hover:text-foreground">
              Refunds
            </Link>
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
