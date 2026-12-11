import type { FileProblem, GeneratedFile } from "./validate-files";
import { isSafePath } from "./validate-files";
import { MAX_GROUPS } from "./limits";
import type { BuildTarget, StoredBuildSpec } from "./spec-schema";

/**
 * What a generator supplies to the shared pipeline (phase 10). Phases 11 to 14 add one generator each
 * (Next.js, Expo, agent, automation). The pipeline never knows which one it runs: it only asks for
 * the rules, the files Synkrave writes itself, and an ordered plan of file groups.
 *
 * No generator is registered in the product yet, so POST /api/build/start answers 501 until phase 11.
 * Tests register a stub through registerGenerator.
 */

export type FileMap = Record<string, string>;

export interface FilePlanGroup {
  /** Short stable name, unique in the plan. */
  key: string;
  title: string;
  /** The exact files the model writes in this group. Anything else it returns is dropped. */
  paths: string[];
  /** What these files must do, in plain words (the build spec is sent along separately). */
  instructions: string;
  /** Existing files whose content the model should see (kept small: it costs input tokens). */
  contextPaths?: string[];
}

export interface CodeGenerator {
  readonly target: BuildTarget;
  /** Fixed rules for the model. Sent as a cached system block, so keep it the same on every call. */
  systemPrompt(): string;
  /** Files Synkrave writes itself (config, layout). The model never writes these. */
  scaffold(spec: StoredBuildSpec): FileMap;
  /** Ordered groups the model writes. One model call each. */
  plan(spec: StoredBuildSpec): FilePlanGroup[];
  /** Extra checks specific to this target. */
  validate?(files: readonly GeneratedFile[], spec: StoredBuildSpec): FileProblem[];
}

const registry = new Map<BuildTarget, CodeGenerator>();

export function registerGenerator(generator: CodeGenerator): void {
  registry.set(generator.target, generator);
}

export function getGenerator(target: BuildTarget): CodeGenerator | undefined {
  return registry.get(target);
}

/** Tests only: start from an empty registry. */
export function clearGenerators(): void {
  registry.clear();
}

/** Problems with a plan, as plain sentences. An empty list means the plan is usable. */
export function checkPlan(plan: readonly FilePlanGroup[], scaffoldPaths: readonly string[]): string[] {
  const problems: string[] = [];
  if (plan.length === 0) problems.push("the plan has no groups");
  if (plan.length > MAX_GROUPS) problems.push(`the plan has more than ${MAX_GROUPS} groups`);
  const keys = new Set<string>();
  const paths = new Set<string>(scaffoldPaths.map((p) => p.toLowerCase()));
  for (const group of plan) {
    if (keys.has(group.key)) problems.push(`duplicate group key ${group.key}`);
    keys.add(group.key);
    if (group.paths.length === 0) problems.push(`group ${group.key} has no files`);
    for (const path of group.paths) {
      if (!isSafePath(path)) problems.push(`unsafe path ${path}`);
      if (paths.has(path.toLowerCase())) problems.push(`path ${path} is planned twice or is also a scaffold file`);
      paths.add(path.toLowerCase());
    }
  }
  return problems;
}

/** Keeps only files the group is allowed to write, in plan order of arrival. Returns what was dropped. */
export function acceptGroupFiles(
  group: Pick<FilePlanGroup, "paths">,
  returned: readonly GeneratedFile[],
): { accepted: GeneratedFile[]; dropped: string[] } {
  const allowed = new Set(group.paths);
  const accepted: GeneratedFile[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const file of returned) {
    if (!allowed.has(file.path) || seen.has(file.path)) {
      dropped.push(file.path);
      continue;
    }
    seen.add(file.path);
    accepted.push(file);
  }
  return { accepted, dropped };
}
