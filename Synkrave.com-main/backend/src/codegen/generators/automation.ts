import type { CodeGenerator } from "../generator";
import { AUTOMATION_SYSTEM_PROMPT } from "./automation-prompt";
import { automationPlan } from "./automation-plan";
import { automationScaffold } from "./automation-scaffold";
import { validateAutomationFiles } from "./automation-validate";

/**
 * The AI automation generator (phase 16): a Next.js project with one route per trigger, a fixed workflow
 * runner and four fixed connectors (https request to allowed hosts, Slack, Discord, email through the
 * customer's Resend account), made from a build spec. It runs on the CUSTOMER's own accounts with the
 * customer's own keys (open decision 9: Synkrave does not run automations). Synkrave writes nearly
 * everything; the model writes only the steps. Nothing goes out until the customer sets AUTOMATION_LIVE=1.
 * Registered for the target "automation" (generators/index.ts). The dry-run preview inside Synkrave is a
 * later phase: it needs the screens that are postponed by the owner.
 */
export const automationGenerator: CodeGenerator = {
  target: "automation",
  systemPrompt: () => AUTOMATION_SYSTEM_PROMPT,
  scaffold: automationScaffold,
  plan: automationPlan,
  validate: validateAutomationFiles,
};
