import type { StoredBuildSpec } from "../spec-schema";
import { parseSchedule } from "./automation-cron";
import { slugOf } from "./web-names";

/**
 * Names and routes for the automation generator (phase 16). Pure and deterministic: the same spec always
 * gives the same routes, so the files Synkrave writes itself and the file the model writes agree.
 */

export interface TriggerRoute {
  id: string;
  type: "webhook" | "schedule" | "event";
  description: string;
  slug: string;
  /** URL path of the route. */
  path: string;
  /** File the route lives in. */
  file: string;
  /** Schedule triggers only. */
  schedule?: string;
  cron?: string;
  cronExact?: boolean;
}

export interface StepPlan {
  id: string;
  title: string;
  action: string;
  connectorHint?: string;
  kind: ConnectorKind;
}

/** The fixed connectors of version 1. "unsupported" means the spec names a service we do not have. */
export type ConnectorKind = "http" | "slack" | "discord" | "telegram" | "ai" | "email" | "none" | "unsupported";

export const CONNECTOR_LABEL: Record<ConnectorKind, string> = {
  http: "ctx.connectors.http (an https request to a host the customer allows)",
  slack: "ctx.connectors.slack (a message to a Slack incoming webhook)",
  discord: "ctx.connectors.discord (a message to a Discord webhook)",
  telegram: "ctx.connectors.telegram (a message to the customer's Telegram chat)",
  ai: "ctx.connectors.ai (send a prompt to an AI model and get text back)",
  email: "ctx.connectors.email (an email sent through the customer's Resend account)",
  none: "no connector (it only works with the trigger data and earlier results)",
  unsupported: "no connector exists for this service in this version",
};

function detect(text: string): ConnectorKind | undefined {
  if (/slack/i.test(text)) return "slack";
  if (/discord/i.test(text)) return "discord";
  if (/telegram/i.test(text)) return "telegram";
  if (/\be-?mails?\b|\bresend\b/i.test(text)) return "email";
  if (/\b(?:https?|webhooks?|api|rest|url|http request)\b/i.test(text)) return "http";
  if (/\b(?:ai|claude|summari[sz]e|classify|translate)\b/i.test(text)) return "ai";
  return undefined;
}

export function connectorKindOf(connector: string | undefined, action: string): ConnectorKind {
  if (connector !== undefined) return detect(connector) ?? "unsupported";
  return detect(action) ?? "none";
}

function automationOf(spec: StoredBuildSpec) {
  return "automation" in spec ? spec.automation : undefined;
}

/** A trigger of type event is delivered like a webhook: another system calls the route. */
export function triggerRoutesOf(spec: StoredBuildSpec): TriggerRoute[] {
  const automation = automationOf(spec);
  if (automation === undefined) return [];
  return automation.triggers.map((trigger) => {
    const slug = slugOf(trigger.id);
    if (trigger.type === "schedule") {
      const guess = parseSchedule(trigger.schedule ?? "");
      return {
        id: trigger.id,
        type: trigger.type,
        description: trigger.description,
        slug,
        path: `/api/cron/${slug}`,
        file: `app/api/cron/${slug}/route.ts`,
        schedule: trigger.schedule ?? "",
        cron: guess.cron,
        cronExact: guess.exact,
      };
    }
    return {
      id: trigger.id,
      type: trigger.type,
      description: trigger.description,
      slug,
      path: `/api/trigger/${slug}`,
      file: `app/api/trigger/${slug}/route.ts`,
    };
  });
}

export function stepsOf(spec: StoredBuildSpec): StepPlan[] {
  const automation = automationOf(spec);
  if (automation === undefined) return [];
  return automation.steps.map((step) => ({
    id: step.id,
    title: step.title,
    action: step.action,
    ...(step.connector === undefined ? {} : { connectorHint: step.connector }),
    kind: connectorKindOf(step.connector, step.action),
  }));
}
