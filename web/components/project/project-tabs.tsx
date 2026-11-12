"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  disabled?: boolean;
}

/** The one panel below the tab bar. Its aria-labelledby points at the active tab. */
export const TAB_PANEL_ID = "project-tabpanel";

export function tabDomId(id: string): string {
  return `project-tab-${id}`;
}

/**
 * The tab bar of the project screen. Roving tabindex: only the active tab is in the Tab order, and
 * Left/Right (wrapping), Home and End move between the enabled tabs and activate them.
 */
export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: readonly TabItem<T>[];
  active: T;
  onChange: (next: T) => void;
  label: string;
}) {
  const buttons = useRef<Map<T, HTMLButtonElement>>(new Map());

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = tabs.filter((tab) => tab.disabled !== true);
    const at = enabled.findIndex((tab) => tab.id === active);
    if (at === -1) return;
    let target: TabItem<T> | undefined;
    switch (event.key) {
      case "ArrowRight":
        target = enabled[(at + 1) % enabled.length];
        break;
      case "ArrowLeft":
        target = enabled[(at - 1 + enabled.length) % enabled.length];
        break;
      case "Home":
        target = enabled[0];
        break;
      case "End":
        target = enabled[enabled.length - 1];
        break;
      default:
        return;
    }
    if (target === undefined) return;
    event.preventDefault();
    onChange(target.id);
    buttons.current.get(target.id)?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-5 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node === null) buttons.current.delete(tab.id);
              else buttons.current.set(tab.id, node);
            }}
            type="button"
            role="tab"
            id={tabDomId(tab.id)}
            aria-selected={selected}
            aria-controls={selected ? TAB_PANEL_ID : undefined}
            tabIndex={selected ? 0 : -1}
            disabled={tab.disabled === true}
            onClick={() => onChange(tab.id)}
            className={cn(
              "-mb-px shrink-0 border-b-2 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
              selected ? "border-foreground font-medium" : "border-transparent text-muted-foreground",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
