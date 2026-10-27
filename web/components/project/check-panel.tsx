"use client";

import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { checkBlueprint } from "@/lib/blueprint-check";

/** The local schema check as a list. It runs in the browser, costs nothing and never changes the blueprint. */
export function CheckPanel({ blueprint, kind }: { blueprint: unknown; kind: string | null }) {
  const issues = useMemo(() => checkBlueprint(blueprint, kind), [blueprint, kind]);

  if (issues.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl border p-4 text-sm">
        <CircleCheck aria-hidden="true" className="size-[18px] shrink-0 text-green-400" />
        Schema check passed. Nothing to fix.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {issues.map((issue, index) => (
        <li key={`${index}-${issue.message}`} className="flex items-start gap-2.5 rounded-xl border p-3 text-[13px] leading-5">
          {issue.level === "error" ? (
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          ) : (
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          )}
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  );
}
