"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { HelperChat } from "@/components/helper/helper-chat";

/** The round chat button in the header. It opens the Synkrave helper. */
export function HelpButton({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Open Synkrave helper"
        onClick={() => setOpen(true)}
        className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-card outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MessageCircle aria-hidden="true" className="size-[18px]" />
      </button>
      <HelperChat open={open} onClose={() => setOpen(false)} userId={userId} />
    </>
  );
}
