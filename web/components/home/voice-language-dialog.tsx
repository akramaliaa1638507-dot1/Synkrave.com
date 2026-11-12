"use client";

import { Check, Search, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { VOICE_LANGUAGES } from "@/lib/voice-languages";
import { cn } from "@/lib/utils";

/** Choose the language the microphone listens for. Ported from the modal in promptWorkbench.tsx. */

function LanguageList({ value, onSelect }: { value: string; onSelect: (value: string) => void }) {
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return VOICE_LANGUAGES;
    return VOICE_LANGUAGES.filter(
      (language) => language.label.toLowerCase().includes(needle) || language.value.toLowerCase().includes(needle),
    );
  }, [query]);

  return (
    <>
      <div className="mb-2 flex min-h-11 items-center gap-2 rounded-xl border bg-background px-3 focus-within:border-ring">
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search languages"
          aria-label="Search languages"
          autoCapitalize="none"
          autoCorrect="off"
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground/60"
        />
      </div>
      {visible.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">No language matches your search.</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {visible.map((language) => {
            const selected = language.value === value;
            return (
              <li key={language.value}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(language.value)}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-[15px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "font-semibold",
                  )}
                >
                  {language.label}
                  {selected && <Check aria-hidden="true" className="size-4 text-brand" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function VoiceLanguageDialog({
  open,
  value,
  onSelect,
  onClose,
}: {
  open: boolean;
  value: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[80dvh] w-[calc(100%-2.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border bg-card p-4 outline-none"
          aria-describedby={undefined}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <Dialog.Title className="text-lg font-bold">Voice language</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close language picker">
                <X aria-hidden="true" className="size-5" />
              </Button>
            </Dialog.Close>
          </div>
          <LanguageList value={value} onSelect={onSelect} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
