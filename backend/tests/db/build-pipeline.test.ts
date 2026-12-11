import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTables, seedUser } from "../helpers/testDb";
import { seedReadySpec, stubGenerator, STUB_ABOUT, STUB_PAGE, usage } from "../helpers/build-fixtures";

vi.mock("../../src/db/client", async () => {
  const { getTestDb } = await import("../helpers/testDb");
  const { db } = await getTestDb();
  return { db, getDB: () => db };
});

// The AI provider is never called. Each test decides what the "model" returns or throws.
vi.mock("../../src/codegen/group-call", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/codegen/group-call")>();
  return { ...original, callGroup: vi.fn() };
});

import { clearGenerators, registerGenerator } from "../../src/codegen/generator";
import { callGroup, GroupCallError } from "../../src/codegen/group-call";
import { costMicroUsd } from "../../src/codegen/job-cost";
import {
  createBuildJob,
  failBuildJob,
  failStaleBuildJobs,
  finishStep,
  groupStep,
  planStep,
  repairStep,
  validateStep,
} from "../../src/codegen/pipeline";
import { DEFAULT_MODEL_ID, getRunnableModel } from "../../src/config/models";
import { db } from "../../src/db";
import { buildFiles, buildJobs } from "../../src/db/schema/build-jobs";
import { isUniqueViolation } from "../../src/lib/http";

/**
 * The code generation pipeline (phase 10) with a stub generator and a mocked model. These tests
 * call the step functions directly, the way the Inngest function does. What they cannot show: that
 * Inngest really runs the steps in order and that the real model returns usable files.
 */

const RATES = getRunnableModel(DEFAULT_MODEL_ID)!.rates;

beforeAll(() => {
  // Make sure the schema exists before the first test touches it.
});

beforeEach(async () => {
  await resetTables();
  clearGenerators();
  registerGenerator(stubGenerator());
  vi.mocked(callGroup).mockReset();
});

async function newJob() {
  const user = await seedUser();
  const spec = await seedReadySpec(user.id);
  const job = await createBuildJob({ userId: user.id, specId: spec.id, target: "web", model: DEFAULT_MODEL_ID });
  return { user, spec, job };
}

const jobRow = async (id: string) => (await db.select().from(buildJobs).where(eq(buildJobs.id, id)))[0]!;
const filesOf = async (id: string) => db.select().from(buildFiles).where(eq(buildFiles.jobId, id));

const answer = (path: string, content: string, u = usage(1000, 2000)) => ({ files: [{ path, content }], usage: u });

describe("createBuildJob", () => {
  it("starts pending with the cap and repair limit of the moment", async () => {
    const { job } = await newJob();
    expect(job).toMatchObject({ status: "pending", target: "web", groupsDone: 0, costMicroUsd: 0 });
    expect(job.costCapMicroUsd).toBeGreaterThan(0);
    expect(job.maxFixAttempts).toBeGreaterThan(-1);
  });

  it("allows one active job per person, and a new one once the first is over", async () => {
    const { user, spec, job } = await newJob();
    let error: unknown;
    try {
      await createBuildJob({ userId: user.id, specId: spec.id, target: "web", model: DEFAULT_MODEL_ID });
    } catch (e) {
      error = e;
    }
    expect(isUniqueViolation(error)).toBe(true);
    await failBuildJob(job.id, "x", "x", null);
    const second = await createBuildJob({ userId: user.id, specId: spec.id, target: "web", model: DEFAULT_MODEL_ID });
    expect(second.status).toBe("pending");
  });
});

describe("the happy path", () => {
  it("plans, writes every group, validates, finishes, and books the cost", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/page.tsx", STUB_PAGE)).mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT));

    expect(await planStep(job.id)).toEqual({ ok: true, groups: 2 });
    expect(await jobRow(job.id)).toMatchObject({ status: "running", stage: "generating", groupsTotal: 2 });
    expect((await filesOf(job.id)).map((f) => f.path)).toEqual(["package.json"]);

    expect(await groupStep(job.id, 0)).toEqual({ ok: true });
    expect(await groupStep(job.id, 1)).toEqual({ ok: true });
    expect(await validateStep(job.id)).toMatchObject({ ok: true, errors: 0, canRepair: false });
    expect(await finishStep(job.id)).toBe(true);

    const row = await jobRow(job.id);
    expect(row).toMatchObject({ status: "completed", stage: "done", groupsDone: 2, inputTokens: 2000, outputTokens: 4000 });
    expect(row.costMicroUsd).toBe(costMicroUsd(RATES, { inputTokens: 2000, outputTokens: 4000, cacheWriteTokens: 0, cacheReadTokens: 0 }));
    expect((await filesOf(job.id)).map((f) => f.path).sort()).toEqual(["app/about/page.tsx", "app/page.tsx", "package.json"]);
    expect(callGroup).toHaveBeenCalledTimes(2);
  });

  it("does not pay twice when a step is retried", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValue(answer("app/page.tsx", STUB_PAGE));
    await planStep(job.id);
    await groupStep(job.id, 0);
    expect(await groupStep(job.id, 0)).toEqual({ ok: true });
    expect(await planStep(job.id)).toEqual({ ok: true, groups: 2 });
    expect(callGroup).toHaveBeenCalledTimes(1);
    expect((await jobRow(job.id)).inputTokens).toBe(1000);
  });

  it("refuses a group that runs before the one in front of it", async () => {
    const { job } = await newJob();
    await planStep(job.id);
    expect(await groupStep(job.id, 1)).toMatchObject({ ok: false, skipped: false, code: "group_out_of_order" });
    expect(callGroup).not.toHaveBeenCalled();
  });

  it("drops files the group may not write", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce({
      files: [
        { path: "app/page.tsx", content: STUB_PAGE },
        { path: "evil.ts", content: "export {}" },
      ],
      usage: usage(10, 10),
    });
    await planStep(job.id);
    await groupStep(job.id, 0);
    expect((await filesOf(job.id)).map((f) => f.path)).not.toContain("evil.ts");
  });
});

describe("the spending cap", () => {
  it("never starts a call that could pass the cap", async () => {
    const { job } = await newJob();
    await planStep(job.id);
    await db.update(buildJobs).set({ costCapMicroUsd: 1 }).where(eq(buildJobs.id, job.id));
    expect(await groupStep(job.id, 0)).toMatchObject({ ok: false, skipped: false, code: "cost_cap_reached" });
    expect(callGroup).not.toHaveBeenCalled();
  });
});

describe("model failures", () => {
  it("are reported, not thrown, and still booked", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockRejectedValueOnce(new GroupCallError(502, "group_too_large", "Too big.", usage(500, 8000)));
    await planStep(job.id);
    const result = await groupStep(job.id, 0);
    expect(result).toMatchObject({ ok: false, skipped: false, code: "group_too_large" });
    expect(await jobRow(job.id)).toMatchObject({ outputTokens: 8000, inputTokens: 500, groupsDone: 0 });

    expect(await failBuildJob(job.id, "group_too_large", "Too big.", "group_too_large")).toBe(true);
    expect(await jobRow(job.id)).toMatchObject({ status: "failed", errorCode: "group_too_large" });
    expect(await failBuildJob(job.id, "other", "Other.", null)).toBe(false);
    expect((await jobRow(job.id)).errorCode).toBe("group_too_large");
  });

  it("a finished job is never failed afterwards", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/page.tsx", STUB_PAGE)).mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT));
    await planStep(job.id);
    await groupStep(job.id, 0);
    await groupStep(job.id, 1);
    await finishStep(job.id);
    expect(await failBuildJob(job.id, "late", "Late.", null)).toBe(false);
    expect((await jobRow(job.id)).status).toBe("completed");
    expect(await finishStep(job.id)).toBe(false);
  });
});

describe("planning problems", () => {
  it("fails when no generator is registered", async () => {
    const { job } = await newJob();
    clearGenerators();
    expect(await planStep(job.id)).toMatchObject({ ok: false, skipped: false, code: "generator_not_available" });
    expect((await jobRow(job.id)).status).toBe("pending");
  });

  it("fails on a plan that plans the same file twice", async () => {
    const { job } = await newJob();
    clearGenerators();
    registerGenerator(
      stubGenerator({
        plan: () => [
          { key: "a", title: "A", paths: ["app/page.tsx"], instructions: "x" },
          { key: "b", title: "B", paths: ["app/page.tsx"], instructions: "x" },
        ],
      }),
    );
    expect(await planStep(job.id)).toMatchObject({ ok: false, code: "plan_invalid" });
  });

  it("skips a job that is not pending", async () => {
    const { job } = await newJob();
    await failBuildJob(job.id, "x", "x", null);
    expect(await planStep(job.id)).toMatchObject({ ok: false, skipped: true });
  });
});

describe("validation and repair", () => {
  async function jobWithMissingAboutPage() {
    const made = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/page.tsx", STUB_PAGE)).mockResolvedValueOnce({ files: [], usage: usage(100, 5) });
    await planStep(made.job.id);
    await groupStep(made.job.id, 0);
    await groupStep(made.job.id, 1);
    return made;
  }

  it("notices a missing file and repairs it, within the attempt limit", async () => {
    const { job } = await jobWithMissingAboutPage();
    await db.update(buildJobs).set({ maxFixAttempts: 2 }).where(eq(buildJobs.id, job.id));

    expect(await validateStep(job.id)).toMatchObject({ ok: true, errors: 1, canRepair: true });
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT, usage(300, 400)));
    expect(await repairStep(job.id)).toEqual({ ok: true });
    expect(await jobRow(job.id)).toMatchObject({ fixAttempts: 1, stage: "repairing" });
    const about = (await filesOf(job.id)).find((f) => f.path === "app/about/page.tsx");
    expect(about?.groupKey).toBe("repair");
    expect(await validateStep(job.id)).toMatchObject({ ok: true, errors: 0 });
  });

  it("does not offer a repair when none is allowed", async () => {
    const { job } = await jobWithMissingAboutPage();
    await db.update(buildJobs).set({ maxFixAttempts: 0 }).where(eq(buildJobs.id, job.id));
    expect(await validateStep(job.id)).toMatchObject({ ok: true, errors: 1, canRepair: false });
    expect(await repairStep(job.id)).toMatchObject({ ok: false, code: "validation_failed" });
  });

  it("flags a secret written into a file", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup)
      .mockResolvedValueOnce(answer("app/page.tsx", "const key = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz';\nexport default function P() { return null; }\n"))
      .mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT));
    await planStep(job.id);
    await groupStep(job.id, 0);
    await groupStep(job.id, 1);
    const checked = await validateStep(job.id);
    expect(checked).toMatchObject({ ok: true, errors: 1 });
    expect(checked.ok && checked.summary).toContain("app/page.tsx");
  });

  it("does not store a file that is too large, and does not crash on it", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/page.tsx", "x".repeat(100_001))).mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT));
    await planStep(job.id);
    expect(await groupStep(job.id, 0)).toEqual({ ok: true });
    await groupStep(job.id, 1);
    expect((await filesOf(job.id)).map((f) => f.path)).not.toContain("app/page.tsx");
    expect(await validateStep(job.id)).toMatchObject({ ok: true, errors: 1 });
  });

  it("does not store a file with a NUL character", async () => {
    const { job } = await newJob();
    vi.mocked(callGroup).mockResolvedValueOnce(answer("app/page.tsx", "a\u0000b")).mockResolvedValueOnce(answer("app/about/page.tsx", STUB_ABOUT));
    await planStep(job.id);
    expect(await groupStep(job.id, 0)).toEqual({ ok: true });
    expect((await filesOf(job.id)).map((f) => f.path)).not.toContain("app/page.tsx");
  });
});

describe("stale jobs", () => {
  it("fails a job that has been waiting too long, and leaves a fresh one alone", async () => {
    const { user, job } = await newJob();
    await db.update(buildJobs).set({ createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) }).where(eq(buildJobs.id, job.id));
    expect(await failStaleBuildJobs(user.id)).toBe(1);
    expect(await jobRow(job.id)).toMatchObject({ status: "failed", errorCode: "build_timed_out" });

    const fresh = await createBuildJob({ userId: user.id, specId: job.specId, target: "web", model: DEFAULT_MODEL_ID });
    expect(await failStaleBuildJobs(user.id)).toBe(0);
    expect((await jobRow(fresh.id)).status).toBe("pending");
  });
});
