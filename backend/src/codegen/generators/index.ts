import { registerGenerator } from "../generator";
import { agentGenerator } from "./agent";
import { automationGenerator } from "./automation";
import { expoGenerator } from "./expo";
import { webGenerator } from "./web";

/**
 * Registers every generator that exists. Called once when the build routes load. Phases 11, 14, 15 and 16
 * each added one. Tests call clearGenerators() and register a stub.
 */
export function registerBuiltinGenerators(): void {
  registerGenerator(webGenerator);
  registerGenerator(expoGenerator);
  registerGenerator(agentGenerator);
  registerGenerator(automationGenerator);
}
