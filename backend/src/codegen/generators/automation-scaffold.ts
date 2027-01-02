import type { FileMap } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { CONNECTOR_LABEL, stepsOf, triggerRoutesOf, type ConnectorKind } from "./automation-names";
import { AUTOMATION_CONNECTORS_FILE, AUTOMATION_TYPES_FILE, AUTOMATION_WORKFLOW_FILE } from "./automation-runtime";
import { AUTOMATION_PAGE_FILE, CRON_ROUTE_TEMPLATE, WEBHOOK_ROUTE_TEMPLATE } from "./automation-web";
import { packageNameOf, plainLine } from "./web-names";

/**
 * The files Synkrave writes itself for a generated automation project (phase 16): a Next.js project that
 * runs on the customer's own Vercel, with one route per trigger, a fixed workflow runner and four fixed
 * connectors. The model writes only lib/steps.ts. Versions are the same as the agent and website
 * generators. Every value from the spec goes into code through JSON.stringify. Nothing here was run
 * through npm or Next (this environment cannot).
 */

export function packageJson(spec: StoredBuildSpec): string {
  return JSON.stringify(
    {
      name: packageNameOf(spec.app_name),
      version: "0.1.0",
      private: true,
      scripts: { dev: "next dev", build: "next build", start: "next start", typecheck: "tsc --noEmit" },
      dependencies: { next: "^16.4.1", react: "^19.2.0", "react-dom": "^19.2.0" },
      devDependencies: { "@types/node": "^22.0.0", "@types/react": "^19.2.0", "@types/react-dom": "^19.2.0", typescript: "~5.9.3" },
    },
    null,
    2,
  );
}

const TSCONFIG = JSON.stringify(
  {
    compilerOptions: {
      target: "ES2022",
      lib: ["dom", "dom.iterable", "esnext"],
      allowJs: false,
      skipLibCheck: true,
      strict: true,
      noEmit: true,
      esModuleInterop: true,
      module: "esnext",
      moduleResolution: "bundler",
      resolveJsonModule: true,
      isolatedModules: true,
      jsx: "react-jsx",
      incremental: true,
      plugins: [{ name: "next" }],
      paths: { "@/*": ["./*"] },
    },
    include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
    exclude: ["node_modules"],
  },
  null,
  2,
);

/** lib/automation-config.ts: the description of the automation, shown on the status page. No secrets. */
export function configFile(spec: StoredBuildSpec): string {
  const triggers = triggerRoutesOf(spec).map((t) => ({ id: t.id, type: t.type, description: t.description, path: t.path }));
  const steps = stepsOf(spec).map((s) => ({ id: s.id, title: s.title, action: s.action }));
  return [
    "// Made by Synkrave from your description. This file only describes the automation for the status page.",
    "",
    "export const automationName = " + JSON.stringify(spec.app_name) + ";",
    "export const automationSummary = " + JSON.stringify(spec.summary) + ";",
    "",
    "export const triggers: ReadonlyArray<{ id: string; type: string; description: string; path: string }> = " +
      JSON.stringify(triggers, null, 2) +
      ";",
    "",
    "export const steps: ReadonlyArray<{ id: string; title: string; action: string }> = " + JSON.stringify(steps, null, 2) + ";",
    "",
  ].join("\n");
}

export function layoutFile(): string {
  return `import type { Metadata } from "next";
import type { ReactNode } from "react";
import { automationName, automationSummary } from "@/lib/automation-config";

export const metadata: Metadata = {
  title: automationName,
  description: automationSummary,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
`;
}

/** vercel.json with one cron entry per schedule trigger. Undefined when there is no schedule trigger. */
export function vercelJson(spec: StoredBuildSpec): string | undefined {
  const crons = triggerRoutesOf(spec)
    .filter((t) => t.type === "schedule" && t.cron !== undefined)
    .map((t) => ({ path: t.path, schedule: t.cron }));
  return crons.length === 0 ? undefined : JSON.stringify({ crons }, null, 2) + "\n";
}

function stepsNote(kind: ConnectorKind, title: string): string {
  return kind === "unsupported"
    ? `- Step "${plainLine(title)}": the service it names has no connector in this version, so the step is skipped and says so.`
    : "";
}

export function readme(spec: StoredBuildSpec): string {
  const triggers = triggerRoutesOf(spec);
  const triggerLines = triggers
    .map((t) => {
      if (t.type === "schedule") {
        const note =
          t.cronExact === true
            ? ""
            : ` The schedule text "${plainLine(t.schedule ?? "")}" could not be fully understood, so check this line in vercel.json.`;
        return `- ${plainLine(t.description)}: runs on the schedule \`${t.cron}\` (UTC) through \`${t.path}\`.${note}`;
      }
      return `- ${plainLine(t.description)}: send a POST to \`${t.path}\` with the header \`x-webhook-secret\`.`;
    })
    .join("\n");
  const skipped = stepsOf(spec)
    .map((s) => stepsNote(s.kind, s.title))
    .filter((l) => l !== "")
    .join("\n");
  const connectorLines = (Object.keys(CONNECTOR_LABEL) as ConnectorKind[])
    .filter((k) => k !== "none" && k !== "unsupported")
    .map((k) => `- ${CONNECTOR_LABEL[k]}`)
    .join("\n");
  return `# ${plainLine(spec.app_name)}

${plainLine(spec.summary)}

Made with Synkrave. This is an automation project. It runs on YOUR accounts (your Vercel, your own keys). Synkrave does not run it and never sees your keys.

## Run it

\`\`\`
npm install
cp .env.example .env.local
npm run dev
\`\`\`

Fill in \`.env.local\` (see the table below). To put it online, import the project into Vercel and add the same environment variables there.

## Dry run first

Nothing goes out until you set \`AUTOMATION_LIVE=1\`. Until then every step runs, but each connector only reports what it WOULD send. The status page at \`/\` shows which mode is on. Add \`?dryRun=1\` to a trigger address to force a dry run even when live.

## Triggers

${triggerLines}

Every trigger refuses to run until its secret is set: \`WEBHOOK_SECRET\` for webhook and event triggers, \`CRON_SECRET\` for schedules. Vercel cron runs in UTC. Check Vercel's current documentation for how often cron may run on your plan and for how \`CRON_SECRET\` is sent.

## Environment variables

| Name | What it is |
|------|------------|
| \`WEBHOOK_SECRET\` | A long random text. Callers send it in the header \`x-webhook-secret\`. |
| \`CRON_SECRET\` | A long random text for schedule triggers. |
| \`AUTOMATION_LIVE\` | \`1\` to really send. Anything else is a dry run. |
| \`HTTP_ALLOWED_HOSTS\` | Hosts the request connector may call, comma separated, for example \`api.example.com\`. Empty means none. |
| \`SLACK_WEBHOOK_URL\` | Your Slack incoming webhook address. |
| \`DISCORD_WEBHOOK_URL\` | Your Discord webhook address. |
| \`TELEGRAM_BOT_TOKEN\`, \`TELEGRAM_CHAT_ID\` | Your bot token (from BotFather) and the chat to write to. |
| \`ALERT_CHANNEL\` | Told about a failed run: slack, discord, telegram or email (with \`ALERT_EMAIL_TO\`). |
| \`ANTHROPIC_API_KEY\` | Your own key, for AI steps. Each AI step costs model credit. |
| \`RESEND_API_KEY\`, \`RESEND_FROM\` | Your Resend key and the sender address. |

## Connectors in this version

${connectorLines}

Other services (for example Google Sheets, Notion or Gmail) have no connector yet.

The email connector uses the Resend send-email API (checked against Resend's documentation on 2026-12-08). The sender in \`RESEND_FROM\` must be an address on a domain you have verified in Resend, otherwise Resend refuses the email. Send one real test email before you rely on it.
${skipped === "" ? "" : "\n" + skipped + "\n"}
## Before you go live

- Keep the secrets long and private. Anyone who has \`WEBHOOK_SECRET\` can start the automation.
- Text from a trigger is untrusted. The steps are written to clip and check it, but read \`lib/steps.ts\` before you send real messages.
- Set a spending or sending limit with your Slack, Discord or email provider if it offers one.
- A trigger that is called twice runs twice. The project does not remove duplicates.

## What is where

- \`lib/steps.ts\`: the steps. Edit this to change what the automation does.
- \`lib/workflow.ts\`: runs the steps in order and stops at the first failure.
- \`lib/connectors.ts\`: the connectors and their safety checks.
- \`app/api/\`: one route per trigger.
`;
}

const ENV_EXAMPLE = [
  "# Long random texts. Never commit the real values.",
  "WEBHOOK_SECRET=",
  "CRON_SECRET=",
  "",
  "# Set to 1 to really send. Anything else is a dry run.",
  "AUTOMATION_LIVE=",
  "",
  "# Hosts the request connector may call, comma separated.",
  "HTTP_ALLOWED_HOSTS=",
  "",
  "SLACK_WEBHOOK_URL=",
  "DISCORD_WEBHOOK_URL=",
  "TELEGRAM_BOT_TOKEN=",
  "TELEGRAM_CHAT_ID=",
  "ANTHROPIC_API_KEY=",
  "# Optional: slack, discord, telegram or email. Told when a live run fails.",
  "ALERT_CHANNEL=",
  "ALERT_EMAIL_TO=",
  "RESEND_API_KEY=",
  "RESEND_FROM=",
  "",
].join("\n");

/** Every file Synkrave writes itself for an automation project made from this spec. */
export function automationScaffold(spec: StoredBuildSpec): FileMap {
  const files: FileMap = {
    "package.json": packageJson(spec) + "\n",
    "tsconfig.json": TSCONFIG + "\n",
    "next.config.ts": 'import type { NextConfig } from "next";\n\nconst config: NextConfig = {};\n\nexport default config;\n',
    ".gitignore": "node_modules\n.next\nout\nnext-env.d.ts\n.env\n.env.local\n*.tsbuildinfo\n",
    ".env.example": ENV_EXAMPLE,
    "README.md": readme(spec),
    "app/layout.tsx": layoutFile(),
    "app/page.tsx": AUTOMATION_PAGE_FILE,
    "lib/automation-config.ts": configFile(spec),
    "lib/automation-types.ts": AUTOMATION_TYPES_FILE,
    "lib/connectors.ts": AUTOMATION_CONNECTORS_FILE,
    "lib/workflow.ts": AUTOMATION_WORKFLOW_FILE,
  };
  for (const trigger of triggerRoutesOf(spec)) {
    const template = trigger.type === "schedule" ? CRON_ROUTE_TEMPLATE : WEBHOOK_ROUTE_TEMPLATE;
    files[trigger.file] = template.replace("__TRIGGER__", () => JSON.stringify({ id: trigger.id, type: trigger.type }));
  }
  const vercel = vercelJson(spec);
  if (vercel !== undefined) files["vercel.json"] = vercel;
  return files;
}
