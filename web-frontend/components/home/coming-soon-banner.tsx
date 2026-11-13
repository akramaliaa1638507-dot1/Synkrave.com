import { Clock } from "lucide-react";

/**
 * "Full-stack app generation" coming-soon notice, ported from mobile-app/components/ComingSoonBanner.tsx.
 * The copy deliberately makes no promise about dates or which plans will include the feature.
 */
export function ComingSoonBanner() {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-l-[3px] border-l-brand bg-card p-4">
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-brand px-2.5 py-0.5 text-[10px] font-bold tracking-[0.12em] text-brand">
        <Clock aria-hidden="true" className="size-[11px]" />
        COMING SOON
      </span>
      <h2 className="text-base font-bold">Full-stack app generation</h2>
      <p className="text-[13px] leading-[19px] text-muted-foreground">
        Go from a blueprint to a complete, working codebase. We&apos;re building it now.
      </p>
    </section>
  );
}
