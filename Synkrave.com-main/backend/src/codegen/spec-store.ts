import { and, eq } from "drizzle-orm";
import { db } from "../db";
import { buildSpecs, type BuildSpecRow } from "../db/schema/build-specs";
import type { BuildSpecKind, StoredBuildSpec } from "./spec-schema";

/** Saves and reads build specs (phase 9). Every read is scoped to the owner, so nobody can read another person's spec. */

export interface SaveBuildSpecInput {
  userId: string;
  kind: BuildSpecKind;
  prompt: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Set for a ready spec. Leave out for a failed attempt. */
  spec?: StoredBuildSpec;
  /** Admin-only note for a failed attempt (lib/failure-detail.ts). */
  errorDetail?: string | null;
}

export async function saveBuildSpec(input: SaveBuildSpecInput): Promise<BuildSpecRow> {
  const [row] = await db
    .insert(buildSpecs)
    .values({
      userId: input.userId,
      kind: input.kind,
      prompt: input.prompt,
      model: input.model,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      spec: input.spec ?? null,
      status: input.spec === undefined ? "failed" : "ready",
      errorDetail: input.spec === undefined ? (input.errorDetail ?? null) : null,
    })
    .returning();
  if (row === undefined) {
    throw new Error("saveBuildSpec: insert returned no row");
  }
  return row;
}

export async function getBuildSpecForUser(userId: string, id: string): Promise<BuildSpecRow | undefined> {
  const [row] = await db
    .select()
    .from(buildSpecs)
    .where(and(eq(buildSpecs.id, id), eq(buildSpecs.userId, userId)))
    .limit(1);
  return row;
}
