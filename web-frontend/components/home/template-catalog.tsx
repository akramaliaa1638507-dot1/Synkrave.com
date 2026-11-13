"use client";

import { Check, ChevronDown, ChevronUp, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { TemplateIcon } from "@/components/home/template-icon";
import type { Template, TemplateDomain } from "@/lib/api/templates";
import { cn } from "@/lib/utils";

const INITIAL_COUNT = 6;
const ALL_DOMAIN_ID = "all";

/**
 * Template grid, ported from mobile-app/components/BlueprintCatalog.tsx: domain filter chips
 * ("All" plus one per domain that still has a template), a card per template with its lock state,
 * and a "View all" toggle that caps the grid at six until pressed. Locking is decided by the
 * server (template.locked). This only reads it.
 */
export function TemplateCatalog({
  domains,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onLockedTemplatePress,
}: {
  domains: readonly TemplateDomain[];
  templates: readonly Template[];
  selectedTemplateId: string | null;
  onSelectTemplate: (template: Template) => void;
  onLockedTemplatePress: (template: Template) => void;
}) {
  const [activeDomain, setActiveDomain] = useState(ALL_DOMAIN_ID);
  const [expanded, setExpanded] = useState(false);

  // The list can change under us (the parent filters it by category), so only offer domains that
  // still have a template, and fall back to "All" if the chosen one vanished.
  const availableDomains = useMemo(
    () => domains.filter((domain) => templates.some((template) => template.domain === domain.id)),
    [domains, templates],
  );
  const domainFilter = availableDomains.some((domain) => domain.id === activeDomain) ? activeDomain : ALL_DOMAIN_ID;
  const filtered = domainFilter === ALL_DOMAIN_ID ? templates : templates.filter((t) => t.domain === domainFilter);
  const visible = expanded ? filtered : filtered.slice(0, INITIAL_COUNT);
  const hasMore = filtered.length > visible.length;
  const lockedCount = filtered.filter((template) => template.locked).length;
  const freeCount = filtered.length - lockedCount;

  const chooseDomain = (domainId: string) => {
    setActiveDomain(domainId);
    setExpanded(false);
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-widest text-brand">STARTER LIBRARY</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Choose a template</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          {lockedCount > 0 ? `${freeCount} free · ${lockedCount} locked` : `${freeCount} templates`}
        </p>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <DomainChip label="All" active={domainFilter === ALL_DOMAIN_ID} onPress={() => chooseDomain(ALL_DOMAIN_ID)} />
        {availableDomains.map((domain) => (
          <DomainChip
            key={domain.id}
            label={domain.label}
            active={domainFilter === domain.id}
            onPress={() => chooseDomain(domain.id)}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {visible.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            selected={template.id === selectedTemplateId}
            onPress={() => (template.locked ? onLockedTemplatePress(template) : onSelectTemplate(template))}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-center text-sm text-muted-foreground">No templates in this category yet.</p>
      )}

      {(hasMore || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="mx-auto inline-flex h-10 items-center gap-1 rounded-md px-3 text-sm font-medium text-brand outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "Show less" : `View all ${filtered.length}`}
          {expanded ? (
            <ChevronUp aria-hidden="true" className="size-4" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-4" />
          )}
        </button>
      )}
    </section>
  );
}

function DomainChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onPress}
      className={cn(
        "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-accent",
      )}
    >
      {label}
    </button>
  );
}

function TemplateCard({
  template,
  selected,
  onPress,
}: {
  template: Template;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={template.locked ? `${template.title}, locked` : template.title}
      onClick={onPress}
      className={cn(
        "relative flex min-h-[112px] flex-col gap-2 rounded-xl border bg-card p-3.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-brand bg-accent ring-1 ring-brand" : "hover:bg-accent",
        template.locked && "opacity-70",
      )}
    >
      <span className="flex items-start justify-between">
        <span className="flex size-9 items-center justify-center rounded-lg bg-accent">
          <TemplateIcon name={template.icon} className="size-[18px] text-brand" />
        </span>
        {template.locked && <Lock aria-hidden="true" className="size-3.5 text-muted-foreground" />}
        {selected && !template.locked && (
          <span className="flex size-5 items-center justify-center rounded-full bg-brand">
            <Check aria-hidden="true" className="size-3.5 text-background" />
          </span>
        )}
      </span>
      <span className="text-sm font-semibold">{template.title}</span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{template.summary}</span>
    </button>
  );
}
