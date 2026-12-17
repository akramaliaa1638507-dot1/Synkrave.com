import type { FilePlanGroup } from "./generator";
import { describeProblems, type FileProblem, type GeneratedFile } from "./validate-files";

/**
 * The text sent to the model for one group of files, and for one repair (phase 10). Pure, so the
 * exact wording is easy to test. The fixed rules and the build spec travel separately as cached
 * system blocks (group-call.ts); this is only the part that changes from call to call.
 */

/** How much existing code one call may carry as context. Context costs input tokens. */
export const MAX_CONTEXT_CHARS = 30_000;

function fileBlock(file: GeneratedFile): string {
  return `--- ${file.path} ---\n${file.content}`;
}

function clip(files: readonly GeneratedFile[], limit: number): string {
  const blocks: string[] = [];
  let used = 0;
  for (const file of files) {
    const block = fileBlock(file);
    if (used + block.length > limit) {
      blocks.push(`--- ${file.path} --- (not shown, too long)`);
      continue;
    }
    used += block.length;
    blocks.push(block);
  }
  return blocks.join("\n\n");
}

export function buildGroupPrompt(group: FilePlanGroup, existingPaths: readonly string[], context: readonly GeneratedFile[]): string {
  const parts = [
    `Write this part of the project: ${group.title}.`,
    group.instructions,
    `Write exactly these files, each one complete, and no others:\n${group.paths.map((p) => `- ${p}`).join("\n")}`,
    existingPaths.length > 0
      ? `These files already exist (do not write them again; use them as they are):\n${existingPaths.map((p) => `- ${p}`).join("\n")}`
      : "No other files exist yet.",
  ];
  if (context.length > 0) {
    parts.push(`Content of the existing files you need to match:\n${clip(context, MAX_CONTEXT_CHARS)}`);
  }
  parts.push("Return the files by calling emit_files.");
  return parts.join("\n\n");
}

export function buildRepairPrompt(
  problems: readonly FileProblem[],
  current: readonly GeneratedFile[],
  targetPaths: readonly string[],
): string {
  const parts = [
    "Some files of this project failed our checks. Fix them.",
    `Problems found:\n${describeProblems(problems)}`,
    `Return the complete corrected content of exactly these files, and no others:\n${targetPaths.map((p) => `- ${p}`).join("\n")}`,
  ];
  if (current.length > 0) {
    parts.push(`Current content of those files:\n${clip(current, MAX_CONTEXT_CHARS)}`);
  } else {
    parts.push("These files are missing, so write them from scratch.");
  }
  parts.push("Return the files by calling emit_files.");
  return parts.join("\n\n");
}
