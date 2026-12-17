import { z } from "zod/v4";
import { inngest } from "../lib/inngest/client";
import { levelForBuildFailure, reportModeA } from "../lib/mode-a-alerts";
import { settleBuildCharge } from "./charge-store";
import { isModeAHalted } from "./guard";
import { failBuildJob, finishStep, groupStep, planStep, repairStep, validateStep, type StepFailure } from "./pipeline";

/**
 * One code generation job as an Inngest function (phase 10). Same idea as lib/inngest/functions.ts:
 * every step.run is its own short invocation, and a model failure never throws, so Inngest never
 * repeats a paid model call. retries: 2 only covers database errors.
 *
 *   plan -> group-0 .. group-n -> validate-0 -> (repair-0 -> validate-1 -> ...) -> finish
 *   any step that reports a failure -> fail (marks the job failed, one place for a future refund)
 *
 * The number of repair rounds is bounded twice: by the job's max_fix_attempts (checked by
 * validateStep) and by MAX_ROUNDS below, so a bug can never make this loop forever.
 *
 * Kill switch (phase 21): every step that calls the model first checks MODE_A_ENABLED and MODE_A_PAUSED
 * (guard.ts). When Mode A is off or paused, that step fails the job instead of calling the model, and the
 * normal fail path returns any reserved credits. Steps that already ran are not repeated (Inngest keeps
 * their results), so a stop takes effect at the next model call, within one step's time. Vercel applies an
 * environment change after a redeploy.
 */

/** The failure a model step reports when Mode A was switched off or paused while the build ran. */
export function haltedFailure(): StepFailure | undefined {
  if (!isModeAHalted()) return undefined;
  return {
    ok: false,
    skipped: false,
    code: "mode_a_stopped",
    message: "Building was paused by Synkrave, so this build was stopped.",
    detail: null,
  };
}

export const BUILD_REQUESTED = "build/requested";

export const buildJobDataSchema = z.object({ jobId: z.uuid() });

export function parseBuildJobData(raw: unknown): { jobId: string } {
  return buildJobDataSchema.parse(raw);
}

/** Absolute ceiling on repair rounds, whatever the job says. Matches MAX_FIX_ATTEMPTS_CEILING in limits.ts. */
const MAX_ROUNDS = 5;

export const buildProjectJob = inngest.createFunction(
  {
    id: "build-project",
    triggers: { event: BUILD_REQUESTED },
    retries: 2,
  },
  async ({ event, step }) => {
    const { jobId } = parseBuildJobData(event.data);

    const fail = async (result: StepFailure) => {
      if (result.skipped) return { jobId, status: "skipped" };
      await step.run("fail", () => failBuildJob(jobId, result.code, result.message, result.detail));
      // Gives the credits of a failed build back (phase 19, part 2). Does nothing when nothing was charged.
      await step.run("settle", () => settleBuildCharge(jobId));
      // Phase 21: one alert per failed build (ids and codes only). A deliberate stop is not an alert.
      if (result.code !== "mode_a_stopped") {
        await step.run("report", () =>
          reportModeA("build_failed", { job_id: jobId, code: result.code }, levelForBuildFailure(result.code)),
        );
      }
      return { jobId, status: "failed" };
    };

    const planned = await step.run("plan", async () => haltedFailure() ?? planStep(jobId));
    if (!planned.ok) return fail(planned);

    for (let index = 0; index < planned.groups; index += 1) {
      const written = await step.run(`group-${index}`, async () => haltedFailure() ?? groupStep(jobId, index));
      if (!written.ok) return fail(written);
    }

    for (let round = 0; round <= MAX_ROUNDS; round += 1) {
      const checked = await step.run(`validate-${round}`, () => validateStep(jobId));
      if (!checked.ok) return fail(checked);
      if (checked.errors === 0) break;
      if (!checked.canRepair || round === MAX_ROUNDS) {
        return fail({
          ok: false,
          skipped: false,
          code: "validation_failed",
          message: "The generated files did not pass the checks.",
          detail: checked.summary,
        });
      }
      const repaired = await step.run(`repair-${round}`, async () => haltedFailure() ?? repairStep(jobId));
      if (!repaired.ok) return fail(repaired);
    }

    await step.run("finish", () => finishStep(jobId));
    // Keeps the real cost of the build and returns the rest of the reserve. Does nothing when nothing was charged.
    await step.run("settle", () => settleBuildCharge(jobId));
    return { jobId, status: "completed" };
  },
);
