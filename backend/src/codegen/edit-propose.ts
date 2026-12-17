import type { ModelRates } from "../config/models";
import type { EditCallInput, EditCallResult } from "./edit-call";
import { MAX_EDIT_REPAIRS, MAX_INSTRUCTION_CHARS } from "./edit-limits";
import { applyEdits, changesOf, type EditOp, type FileChange } from "./edit-ops";
import { buildEditPrompt, EDIT_SYSTEM_PROMPT } from "./edit-prompt";
import { selectFiles } from "./edit-select";
import type { CodeGenerator, FileMap } from "./generator";
import { addUsage, costMicroUsd, worstCaseCallMicroUsd, wouldPassCap, ZERO_USAGE, type UsageTotals } from "./job-cost";
import type { BuildTarget, StoredBuildSpec } from "./spec-schema";
import { describeProblems, errorsOf, validateFileSet, type FileProblem, type GeneratedFile } from "./validate-files";

/**
 * A chat fix, start to finish, without touching the database (phase 17): choose the files, ask the model
 * for edit operations, apply them to a COPY, check the result, and give one chance to correct. Pure
 * apart from the model call, which is passed in (so tests use a fake).
 *
 * What it checks after applying: the same file checks as a build (validateFileSet and the target's own
 * checks), but only problems the edit CAUSED count as errors. A project that already had a problem is
 * not blamed on the person's fix. The model is asked to correct a bad proposal at most MAX_EDIT_REPAIRS
 * times, and a call that could pass the cost cap never starts.
 */

export interface ProposeInput {
  target: BuildTarget;
  spec: StoredBuildSpec;
  files: FileMap;
  instruction: string;
  /** Files the person named, shown to the model in full. Unknown paths are ignored. */
  namedPaths?: readonly string[];
  model: { apiModelId: string; rates: ModelRates };
  generator: CodeGenerator | undefined;
  maxTokens: number;
  capMicroUsd: number;
  call: (input: EditCallInput) => Promise<EditCallResult>;
}

export type ProposeResult =
  | {
      ok: true;
      summary: string;
      note: string | undefined;
      ops: EditOp[];
      changes: FileChange[];
      before: Record<string, string | null>;
      usage: UsageTotals;
      costMicroUsd: number;
      attempts: number;
    }
  | { ok: false; status: number; code: string; message: string; usage: UsageTotals; costMicroUsd: number };

const toList = (files: FileMap): GeneratedFile[] => Object.entries(files).map(([path, content]) => ({ path, content }));

function problemsOf(files: FileMap, spec: StoredBuildSpec, generator: CodeGenerator | undefined): FileProblem[] {
  const list = toList(files);
  return [...validateFileSet(list), ...(generator?.validate?.(list, spec) ?? [])];
}

const keyOf = (p: FileProblem) => `${p.path}|${p.code}|${p.message}`;

export function cleanInstruction(raw: string): string | undefined {
  const text = raw.trim();
  return text.length === 0 || text.length > MAX_INSTRUCTION_CHARS ? undefined : text;
}

export async function proposeEdit(input: ProposeInput): Promise<ProposeResult> {
  const instruction = cleanInstruction(input.instruction);
  if (instruction === undefined) {
    return {
      ok: false,
      status: 400,
      code: "instruction_invalid",
      message: `Describe the change in 1 to ${MAX_INSTRUCTION_CHARS} characters.`,
      usage: ZERO_USAGE,
      costMicroUsd: 0,
    };
  }

  const paths = Object.keys(input.files).sort();
  const named = (input.namedPaths ?? []).filter((p) => p in input.files);
  const shownPaths = selectFiles(input.files, instruction, named);
  const shown: FileMap = Object.fromEntries(shownPaths.map((p) => [p, input.files[p] as string]));
  const specJson = JSON.stringify(input.spec);
  const alreadyWrong = new Set(errorsOf(problemsOf(input.files, input.spec, input.generator)).map(keyOf));

  let usage = ZERO_USAGE;
  let feedback: string | undefined;
  const fail = (status: number, code: string, message: string): ProposeResult => ({
    ok: false,
    status,
    code,
    message,
    usage,
    costMicroUsd: costMicroUsd(input.model.rates, usage),
  });

  for (let attempt = 0; attempt <= MAX_EDIT_REPAIRS; attempt += 1) {
    const userContent = buildEditPrompt({ paths, shown, instruction, ...(feedback === undefined ? {} : { feedback }) });
    const worst = worstCaseCallMicroUsd(
      input.model.rates,
      EDIT_SYSTEM_PROMPT.length + specJson.length + userContent.length,
      input.maxTokens,
    );
    if (wouldPassCap(costMicroUsd(input.model.rates, usage), worst, input.capMicroUsd)) {
      return fail(402, "edit_cost_cap", "This fix reached its spending limit and was stopped. Try a smaller change.");
    }

    let called: EditCallResult;
    try {
      called = await input.call({
        apiModelId: input.model.apiModelId,
        systemPrompt: EDIT_SYSTEM_PROMPT,
        specJson,
        userContent,
        maxTokens: input.maxTokens,
      });
    } catch (error) {
      const failedUsage = (error as { usage?: UsageTotals }).usage;
      if (failedUsage !== undefined) usage = addUsage(usage, failedUsage);
      const status = (error as { status?: number }).status ?? 502;
      const code = (error as { code?: string }).code ?? "edit_failed";
      const message = error instanceof Error ? error.message : "The AI engine failed to propose a change.";
      return fail(status, code, message);
    }
    usage = addUsage(usage, called.usage);

    if (called.ops.length === 0) {
      return fail(422, "edit_no_change", called.note ?? called.summary ?? "The AI engine did not propose any change.");
    }

    const applied = applyEdits(input.files, called.ops, input.target);
    if (!applied.ok) {
      feedback = applied.errors.map((e) => `- ${e}`).join("\n");
      continue;
    }
    const caused = errorsOf(problemsOf(applied.files, input.spec, input.generator)).filter((p) => !alreadyWrong.has(keyOf(p)));
    if (caused.length > 0) {
      feedback = describeProblems(caused);
      continue;
    }
    return {
      ok: true,
      summary: called.summary,
      note: called.note,
      ops: called.ops,
      changes: changesOf(applied.before, applied.files),
      before: applied.before,
      usage,
      costMicroUsd: costMicroUsd(input.model.rates, usage),
      attempts: attempt + 1,
    };
  }
  return fail(
    422,
    "edit_invalid",
    "The AI engine could not make that change cleanly. Try describing it differently or asking for a smaller change.",
  );
}
