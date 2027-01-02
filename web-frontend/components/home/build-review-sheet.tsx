"use client";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import type { CapabilityReport } from "@/lib/api/build";

/** Says what will work and what will not, before the build spends any credits. */
export function BuildReviewSheet({ report, onAnswer }: { report: CapabilityReport | null; onAnswer: (start: boolean) => void }) {
  const groups = [
    { title: "Will work", lines: report?.works ?? [] },
    { title: "Demo only", lines: report?.demoOnly ?? [] },
    { title: "Not supported", lines: report?.notSupported ?? [] },
  ];
  return (
    <Sheet open={report !== null} onOpenChange={(open) => !open && onAnswer(false)} title="Before you build">
      <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto">
        {groups
          .filter((group) => group.lines.length > 0)
          .map((group) => (
            <div key={group.title}>
              <p className="text-sm font-semibold">{group.title}</p>
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {group.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
      </div>
      <Button className="h-12 shrink-0" onClick={() => onAnswer(true)}>
        Start build
      </Button>
      <Button variant="outline" className="h-12 shrink-0" onClick={() => onAnswer(false)}>
        Cancel
      </Button>
    </Sheet>
  );
}
