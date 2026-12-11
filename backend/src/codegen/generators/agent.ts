import type { CodeGenerator } from "../generator";
import { AGENT_SYSTEM_PROMPT } from "./agent-prompt";
import { agentPlan } from "./agent-plan";
import { agentScaffold } from "./agent-scaffold";
import { validateAgentFiles } from "./agent-validate";

/**
 * The AI agent generator (phase 15): a Next.js project with a chat page, one API route and an agent loop,
 * made from a build spec. It runs on the CUSTOMER's own accounts and calls the model with the customer's
 * own key (open decision 9: Synkrave does not host agents). Synkrave writes nearly everything itself; the
 * model writes only the tools and the sample knowledge. Registered for the target "agent"
 * (generators/index.ts). The test chat inside Synkrave (mocked tools) is a later phase: it needs the
 * screens that are postponed by the owner.
 */
export const agentGenerator: CodeGenerator = {
  target: "agent",
  systemPrompt: () => AGENT_SYSTEM_PROMPT,
  scaffold: agentScaffold,
  plan: agentPlan,
  validate: validateAgentFiles,
};
