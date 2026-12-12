import type { BuildSpecKind, BuildTarget } from "./spec-schema";
import { buildTargetsForKind } from "./spec-schema";

/**
 * Mode A or Mode B for one request (phase 9). Pure and free: no database, no network, no AI.
 *
 * The caller has already checked that Mode A is switched on and that this person may use it
 * (routes/build.ts answers 404 otherwise, so the old flow is all anyone else ever sees).
 *
 *   the person asked for "blueprint"  ->  Mode B (exactly today's blueprint flow)
 *   otherwise                         ->  Mode A (the default)
 *   Mode A but the kind is not clear  ->  Mode A, reason kind_unclear: the person is asked
 *
 * Mode B is not changed by this file. It only says which flow a request belongs to.
 */

export type RequestedMode = "build" | "blueprint";

export type ModeReason = "mode_a_default" | "blueprint_requested" | "kind_unclear";

export interface ModeDecision {
  readonly mode: "A" | "B";
  readonly reason: ModeReason;
  readonly kind: BuildSpecKind | null;
  /** What Mode A would build. Empty for Mode B or when the kind is unclear. */
  readonly targets: readonly BuildTarget[];
}

export function decideMode(input: { requestedMode: RequestedMode | undefined; kind: BuildSpecKind | null }): ModeDecision {
  if (input.requestedMode === "blueprint") {
    return { mode: "B", reason: "blueprint_requested", kind: input.kind, targets: [] };
  }
  if (input.kind === null) {
    return { mode: "A", reason: "kind_unclear", kind: null, targets: [] };
  }
  return { mode: "A", reason: "mode_a_default", kind: input.kind, targets: buildTargetsForKind(input.kind) };
}
