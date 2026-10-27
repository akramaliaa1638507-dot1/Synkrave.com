import type { ReactNode } from "react";
import { blueprintStats } from "@/lib/blueprint-view";

/**
 * The structure of a saved blueprint as plain cards, per kind:
 *   website     pages (with how many sections each has), forms, integrations
 *   automation  triggers, then the steps in order with what comes next
 *   agent       tools, guardrails, workflows, handoffs
 * Read only. The blueprint arrives as loose data, so every read is defensive and nothing here
 * throws. Older-format projects (no kind) have no structure view; the Details tab shows them.
 */
type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list(doc: Rec, key: string): Rec[] {
  const value = doc[key];
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function pretty(value: unknown): string {
  return text(value).replaceAll("_", " ");
}

function joinParts(parts: readonly string[]): string {
  return parts.filter((part) => part !== "").join(" · ");
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
        <span className="rounded-full border px-1.5 py-px text-[10px] font-medium">{count}</span>
      </h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

function Item({ title, meta, body, step }: { title: string; meta?: string; body?: string; step?: number }) {
  return (
    <li className="flex gap-3 rounded-xl border p-3">
      {step !== undefined && (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium text-muted-foreground">{step}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words">{title}</p>
        {meta !== undefined && meta !== "" && <p className="mt-0.5 text-xs text-brand">{meta}</p>}
        {body !== undefined && body !== "" && <p className="mt-1 text-[13px] leading-5 break-words text-muted-foreground">{body}</p>}
      </div>
    </li>
  );
}

function WebsiteGroups({ doc }: { doc: Rec }) {
  const sections = list(doc, "sections");
  return (
    <>
      <Group title="Pages" count={list(doc, "pages").length}>
        {list(doc, "pages").map((page, index) => {
          const id = text(page["id"]);
          const inPage = sections.filter((section) => text(section["page_id"]) === id).length;
          return (
            <Item
              key={`${id}-${index}`}
              title={text(page["name"]) || id || "Page"}
              meta={joinParts([text(page["path"]), inPage > 0 ? `${inPage} ${inPage === 1 ? "section" : "sections"}` : ""])}
              body={text(page["purpose"])}
            />
          );
        })}
      </Group>
      <Group title="Forms" count={list(doc, "forms").length}>
        {list(doc, "forms").map((form, index) => {
          const fields = Array.isArray(form["fields"]) ? form["fields"].length : 0;
          return (
            <Item
              key={`${text(form["id"])}-${index}`}
              title={text(form["name"]) || "Form"}
              meta={joinParts([`${fields} ${fields === 1 ? "field" : "fields"}`, text(form["destination"]) === "" ? "" : `sends to ${pretty(form["destination"])}`])}
              body={text(form["purpose"])}
            />
          );
        })}
      </Group>
      <Group title="Integrations" count={list(doc, "integrations").length}>
        {list(doc, "integrations").map((item, index) => (
          <Item key={`${text(item["id"])}-${index}`} title={text(item["name"]) || "Integration"} body={text(item["purpose"])} />
        ))}
      </Group>
    </>
  );
}

function AutomationGroups({ doc }: { doc: Rec }) {
  const steps = list(doc, "steps");
  const nameById = new Map<string, string>();
  for (const step of steps) nameById.set(text(step["id"]), text(step["name"]));
  return (
    <>
      <Group title="Triggers" count={list(doc, "triggers").length}>
        {list(doc, "triggers").map((trigger, index) => (
          <Item
            key={`${text(trigger["id"])}-${index}`}
            title={text(trigger["name"]) || "Trigger"}
            meta={joinParts([pretty(trigger["type"]), text(trigger["app"])])}
            body={text(trigger["description"])}
          />
        ))}
      </Group>
      <Group title="Steps" count={steps.length}>
        {steps.map((step, index) => {
          const next = nameById.get(text(step["next"]));
          const branches = Array.isArray(step["branches"]) ? step["branches"].length : 0;
          return (
            <Item
              key={`${text(step["id"])}-${index}`}
              step={index + 1}
              title={text(step["name"]) || "Step"}
              meta={joinParts([pretty(step["type"]), text(step["app"]), text(step["operation"])])}
              body={joinParts([
                text(step["description"]),
                next !== undefined && next !== "" ? `Then: ${next}` : "",
                branches > 0 ? `${branches} extra ${branches === 1 ? "path" : "paths"}` : "",
              ])}
            />
          );
        })}
      </Group>
      <Group title="Integrations" count={list(doc, "integrations").length}>
        {list(doc, "integrations").map((item, index) => (
          <Item key={`${text(item["id"])}-${index}`} title={text(item["app"]) || "Integration"} meta={pretty(item["auth"])} body={text(item["purpose"])} />
        ))}
      </Group>
      <Group title="Error handling" count={list(doc, "error_policies").length}>
        {list(doc, "error_policies").map((policy, index) => (
          <Item
            key={`${text(policy["id"])}-${index}`}
            title={`${pretty(policy["strategy"]) || "Policy"} on ${text(policy["applies_to"]) === "all" ? "all steps" : (nameById.get(text(policy["applies_to"])) ?? text(policy["applies_to"]))}`}
          />
        ))}
      </Group>
    </>
  );
}

function AgentGroups({ doc }: { doc: Rec }) {
  return (
    <>
      <Group title="Tools" count={list(doc, "tools").length}>
        {list(doc, "tools").map((tool, index) => (
          <Item key={`${text(tool["id"])}-${index}`} title={text(tool["name"]) || "Tool"} meta={pretty(tool["kind"])} body={text(tool["description"])} />
        ))}
      </Group>
      <Group title="Guardrails" count={list(doc, "guardrails").length}>
        {list(doc, "guardrails").map((rule, index) => (
          <Item
            key={`${text(rule["id"])}-${index}`}
            title={text(rule["rule"]) || "Rule"}
            meta={joinParts([pretty(rule["type"]), text(rule["severity"])])}
          />
        ))}
      </Group>
      <Group title="Workflows" count={list(doc, "workflows").length}>
        {list(doc, "workflows").map((flow, index) => {
          const steps = Array.isArray(flow["steps"]) ? flow["steps"].length : 0;
          return (
            <Item
              key={`${text(flow["id"])}-${index}`}
              title={text(flow["name"]) || "Workflow"}
              meta={`${steps} ${steps === 1 ? "step" : "steps"}`}
              body={text(flow["when"])}
            />
          );
        })}
      </Group>
      <Group title="Handoffs" count={list(doc, "handoffs").length}>
        {list(doc, "handoffs").map((handoff, index) => (
          <Item
            key={`${text(handoff["id"])}-${index}`}
            title={text(handoff["name"]) || "Handoff"}
            meta={joinParts([`to ${pretty(handoff["target"])}`, text(handoff["target_name"])])}
            body={text(handoff["condition"])}
          />
        ))}
      </Group>
    </>
  );
}

function KindGroups({ doc, kind }: { doc: Rec; kind: string }) {
  switch (kind) {
    case "website":
      return <WebsiteGroups doc={doc} />;
    case "automation":
      return <AutomationGroups doc={doc} />;
    case "agent":
      return <AgentGroups doc={doc} />;
    default:
      return null;
  }
}

export function StructureView({ blueprint, kind }: { blueprint: unknown; kind: string | null }) {
  if (kind === null || !isRecord(blueprint)) {
    return (
      <p className="rounded-xl border p-4 text-sm text-muted-foreground">
        This project uses the older format, so there is no structure view. Open the Details tab to see it.
      </p>
    );
  }
  const stats = blueprintStats(blueprint, kind);
  return (
    <div className="flex flex-col gap-5">
      {stats.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {stats.map((stat) => (
            <li key={stat.label} className="flex min-w-[72px] flex-col items-center rounded-lg border px-3 py-2">
              <span className="text-base font-bold">{stat.value}</span>
              <span className="text-xs text-muted-foreground">{stat.label}</span>
            </li>
          ))}
        </ul>
      )}
      <KindGroups doc={blueprint} kind={kind} />
    </div>
  );
}
