import type { CodeGenerator } from "../generator";
import { EXPO_SYSTEM_PROMPT } from "./expo-prompt";
import { expoPlan } from "./expo-plan";
import { expoScaffold } from "./expo-scaffold";
import { validateExpoFiles } from "./expo-validate";

/**
 * The Expo (React Native) generator (phase 14): a front-end only mobile app with sample data, made from
 * a build spec. Synkrave writes the project files, the model writes the screens. It runs inside the
 * shared pipeline (codegen/pipeline.ts) and is registered for the target "expo" (generators/index.ts).
 *
 * Also the phone half of a Website plus App. The two halves are two jobs from the same spec, one per
 * target, run one after the other (a person has one active build at a time). Live preview of an Expo app
 * is a later phase (it needs the preview machine and screens that are postponed by the owner).
 */
export const expoGenerator: CodeGenerator = {
  target: "expo",
  systemPrompt: () => EXPO_SYSTEM_PROMPT,
  scaffold: expoScaffold,
  plan: expoPlan,
  validate: validateExpoFiles,
};
