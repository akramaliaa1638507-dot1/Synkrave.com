import type { CodeGenerator } from "../generator";
import { WEB_SYSTEM_PROMPT } from "./web-prompt";
import { webPlan } from "./web-plan";
import { webScaffold } from "./web-scaffold";
import { validateWebFiles } from "./web-validate";

/**
 * The Next.js (Tailwind) generator (phase 11): a front-end only site with sample data, made from a
 * build spec. Synkrave writes the project files, the model writes the pages. It runs inside the shared
 * pipeline (codegen/pipeline.ts) and is registered for the target "web" (generators/index.ts).
 *
 * Also used for the web part of a Website plus App (phase 14) and for a Web Platform, which for now is
 * the same front-end only site (open decision 5, option A).
 */
export const webGenerator: CodeGenerator = {
  target: "web",
  systemPrompt: () => WEB_SYSTEM_PROMPT,
  scaffold: webScaffold,
  plan: webPlan,
  validate: validateWebFiles,
};
