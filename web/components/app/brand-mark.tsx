import Image from "next/image";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

// The BETA badge is on by default. Set NEXT_PUBLIC_SHOW_BETA_BADGE to 0 or false in Vercel
// (Settings > Environment Variables) and redeploy to hide it. Read when the site is built.
const SHOW_BETA = !["0", "false"].includes((process.env.NEXT_PUBLIC_SHOW_BETA_BADGE ?? "").trim().toLowerCase());

/** The official logo (public/logo-mark.png, 189x170), the brand name and the optional BETA badge. */
export function BrandMark({ size = "md" }: { size?: "sm" | "md" }) {
  const width = size === "md" ? 30 : 26;
  const height = Math.round((width * 170) / 189);
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Image src="/logo-mark.png" alt="" width={width} height={height} priority className="shrink-0" />
      <span className={cn("shrink-0 font-semibold tracking-tight", size === "md" ? "text-[17px]" : "text-base")}>
        {BRAND.name}
      </span>
      {SHOW_BETA && (
        <span aria-label="Beta" className="shrink-0 rounded-full border px-1.5 py-px text-[10px] font-semibold tracking-wider text-brand">
          BETA
        </span>
      )}
    </div>
  );
}
