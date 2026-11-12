import { failGeneration, parseJobData, runModelStep } from "../generation-job";
import { GENERATION_REQUESTED, inngest } from "./client";

/**
 * One blueprint generation as an Inngest function. Two steps, each its own invocation:
 *
 *   call-model        the paid model call (up to about 200 s in the worst case, see
 *                     lib/anthropic.ts: 100 s per attempt, one retry) and, on success, the save
 *   fail-and-refund   only when the model step reported a failure
 *
 * retries: 2 applies to steps that throw, which means database errors. A model failure does not
 * throw (see runModelStep), so it never triggers a second paid model call.
 *
 * If a run still ends up stuck as "pending" (for example the database was down through every
 * retry), failStalePendingRuns fails and refunds it after 10 minutes, and GET
 * /api/generate/:id/status runs that sweep, so the person polling sees the result.
 */
export const generateBlueprintJob = inngest.createFunction(
  {
    id: "generate-blueprint",
    triggers: { event: GENERATION_REQUESTED },
    retries: 2,
  },
  async ({ event, step }) => {
    const { generationId } = parseJobData(event.data);

    const result = await step.run("call-model", () => runModelStep(event.data));
    if (result.ok) {
      return { generationId, status: "completed" };
    }
    if (result.skipped) {
      return { generationId, status: "skipped" };
    }

    await step.run("fail-and-refund", () => failGeneration(generationId, result.message, result.detail));
    return { generationId, status: "failed" };
  },
);
