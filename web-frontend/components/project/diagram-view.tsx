import { Fragment, type ReactNode } from "react";
import { blueprintStats } from "@/lib/blueprint-view";

/**
 * The blueprint as a diagram of cards, per kind. A card is a title with rows under it. A row in
 * cyan with an arrow is a link to another card (a step that comes next, a tool a rule uses, the
 * page a form sits on). In a flow (automation) a cyan line joins one card to the next.
 *   website     one card per page: its sections, its forms and where its buttons lead; integrations
 *   automation  triggers, then the steps in order with their branches, then error handling
 *   agent       tools (and what uses them), guardrails, workflows (and the tool each step uses), handoffs
 *   app         one card per screen (its blocks, the data they show, where buttons lead), then the data models and the API endpoints
 *   website_app the website pages, then the app screens, models and endpoints (one shared backend)
 *   web_platform the website pages, then the data models and endpoints (no app)
 * Read only. The blueprint arrives as loose data, so every read is defensive and never throws.
 */
type Rec = Record<string, unknown>;

interface Row {
  text: string;
  link?: boolean;
}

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

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 3)}...` : value;
}

function parts(items: readonly string[]): string {
  return items.filter((item) => item !== "").join(" · ");
}

function nameMap(items: readonly Rec[], key = "name"): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of items) map.set(text(item["id"]), text(item[key]));
  return map;
}

function Card({ title, tag, rows }: { title: string; tag?: string; rows: readonly Row[] }) {
  return (
    <div className="rounded-xl border text-[13px]">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <span className="min-w-0 truncate text-sm font-medium">{title}</span>
        {tag !== undefined && tag !== "" && <span className="shrink-0 text-xs text-muted-foreground">{tag}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-2 text-muted-foreground">Nothing here yet.</p>
      ) : (
        <ul>
          {rows.map((row, index) => (
            <li
              key={`${index}-${row.text}`}
              className={row.link === true ? "px-3 py-1.5 break-words text-brand" : "px-3 py-1.5 break-words text-muted-foreground"}
            >
              {row.link === true ? `→ ${row.text}` : row.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

function Connector() {
  return <div aria-hidden="true" className="mx-auto h-5 w-px bg-brand" />;
}

function WebsiteDiagram({ doc, withIntegrations = true }: { doc: Rec; withIntegrations?: boolean }) {
  const pages = list(doc, "pages");
  const sections = list(doc, "sections");
  const forms = list(doc, "forms");
  const pageNames = nameMap(pages);
  return (
    <>
      {pages.map((page, index) => {
        const id = text(page["id"]);
        const rows: Row[] = [];
        for (const section of sections.filter((item) => text(item["page_id"]) === id)) {
          rows.push({ text: parts([clip(text(section["heading"]) || pretty(section["type"]), 40), pretty(section["type"])]) });
          const target = text(section["cta_target"]);
          const targetName = pageNames.get(target);
          if (targetName !== undefined && targetName !== "")
            rows.push({ text: `${clip(text(section["cta_label"]) || "button", 30)} to ${targetName}`, link: true });
        }
        for (const form of forms.filter((item) => text(item["placed_on"]) === id)) {
          rows.push({ text: `form ${text(form["name"])} sends to ${pretty(form["destination"])}`, link: true });
        }
        return <Card key={`${id}-${index}`} title={text(page["name"]) || "Page"} tag={text(page["path"])} rows={rows} />;
      })}
      {withIntegrations && list(doc, "integrations").length > 0 && (
        <Card
          title="Integrations"
          rows={list(doc, "integrations").map((item) => ({ text: parts([text(item["name"]), clip(text(item["purpose"]), 60)]) }))}
        />
      )}
    </>
  );
}

function AppDiagram({ doc }: { doc: Rec }) {
  const screens = list(doc, "screens");
  const blocks = list(doc, "blocks");
  const models = list(doc, "models");
  const endpoints = list(doc, "endpoints");
  const screenNames = nameMap(screens);
  const modelNames = nameMap(models);
  return (
    <>
      {screens.map((screen, index) => {
        const id = text(screen["id"]);
        const rows: Row[] = [];
        for (const block of blocks.filter((item) => text(item["screen_id"]) === id)) {
          rows.push({ text: parts([clip(text(block["heading"]) || pretty(block["type"]), 40), pretty(block["type"])]) });
          const source = modelNames.get(text(block["data_model"]));
          if (source !== undefined && source !== "") rows.push({ text: `shows ${source}`, link: true });
          const targetName = screenNames.get(text(block["action_target"]));
          if (targetName !== undefined && targetName !== "")
            rows.push({ text: `${clip(text(block["action_label"]) || "button", 30)} to ${targetName}`, link: true });
        }
        return (
          <Card
            key={`${id}-${index}`}
            title={text(screen["name"]) || "Screen"}
            tag={parts([text(screen["route"]), pretty(screen["nav"])])}
            rows={rows}
          />
        );
      })}
      {models.length > 0 && (
        <>
          <Heading>Data models</Heading>
          {models.map((model, index) => (
            <Card
              key={`${text(model["id"])}-${index}`}
              title={text(model["name"]) || "Model"}
              rows={(Array.isArray(model["fields"]) ? model["fields"].filter(isRecord) : []).map((field) => ({
                text: parts([text(field["name"]), pretty(field["type"]), field["required"] === false ? "optional" : ""]),
              }))}
            />
          ))}
        </>
      )}
      {endpoints.length > 0 && (
        <>
          <Heading>API endpoints (Express)</Heading>
          <Card
            title="Endpoints"
            tag={`${endpoints.length}`}
            rows={endpoints.map((endpoint) => ({
              text: parts([`${text(endpoint["method"])} ${text(endpoint["path"])}`, pretty(endpoint["auth"])]),
            }))}
          />
        </>
      )}
      {list(doc, "integrations").length > 0 && (
        <Card
          title="Integrations"
          rows={list(doc, "integrations").map((item) => ({ text: parts([text(item["name"]), clip(text(item["purpose"]), 60)]) }))}
        />
      )}
    </>
  );
}

/** The steps in the order the flow runs them: from the first trigger along `next`, then any left over. */
function orderedSteps(steps: readonly Rec[], triggers: readonly Rec[]): Rec[] {
  const byId = new Map<string, Rec>();
  for (const step of steps) byId.set(text(step["id"]), step);
  const seen = new Set<string>();
  const ordered: Rec[] = [];
  const walk = (startId: string) => {
    let current = byId.get(startId);
    while (current !== undefined && !seen.has(text(current["id"]))) {
      seen.add(text(current["id"]));
      ordered.push(current);
      current = byId.get(text(current["next"]));
    }
  };
  for (const trigger of triggers) walk(text(trigger["starts_at"]));
  for (const step of steps) if (!seen.has(text(step["id"]))) walk(text(step["id"]));
  return ordered;
}

function AutomationDiagram({ doc }: { doc: Rec }) {
  const triggers = list(doc, "triggers");
  const steps = list(doc, "steps");
  const stepNames = nameMap(steps);
  const ordered = orderedSteps(steps, triggers);
  const policies = list(doc, "error_policies");
  return (
    <>
      {triggers.map((trigger, index) => (
        <Fragment key={`${text(trigger["id"])}-${index}`}>
          <Card
            title={text(trigger["name"]) || "Trigger"}
            tag="trigger"
            rows={[
              { text: parts([pretty(trigger["type"]), text(trigger["app"])]) },
              ...(stepNames.get(text(trigger["starts_at"]))
                ? [{ text: `starts ${stepNames.get(text(trigger["starts_at"]))}`, link: true }]
                : []),
            ]}
          />
          <Connector />
        </Fragment>
      ))}
      {ordered.map((step, index) => {
        const rows: Row[] = [{ text: parts([pretty(step["type"]), text(step["app"]), text(step["operation"])]) }];
        if (text(step["description"]) !== "") rows.push({ text: clip(text(step["description"]), 90) });
        for (const branch of Array.isArray(step["branches"]) ? step["branches"].filter(isRecord) : []) {
          rows.push({
            text: `${text(branch["label"]) || "if"} to ${stepNames.get(text(branch["goto"])) ?? text(branch["goto"])}`,
            link: true,
          });
        }
        return (
          <Fragment key={`${text(step["id"])}-${index}`}>
            <Card title={text(step["name"]) || "Step"} tag={`step ${index + 1}`} rows={rows} />
            {index < ordered.length - 1 && <Connector />}
          </Fragment>
        );
      })}
      {policies.length > 0 && (
        <>
          <Heading>Error handling</Heading>
          <Card
            title="If something fails"
            rows={policies.map((policy) => ({
              text: `${pretty(policy["strategy"])} on ${text(policy["applies_to"]) === "all" ? "all steps" : (stepNames.get(text(policy["applies_to"])) ?? text(policy["applies_to"]))}`,
            }))}
          />
        </>
      )}
    </>
  );
}

function AgentDiagram({ doc }: { doc: Rec }) {
  const tools = list(doc, "tools");
  const guardrails = list(doc, "guardrails");
  const workflows = list(doc, "workflows");
  const toolNames = nameMap(tools);
  return (
    <>
      {tools.length > 0 && <Heading>Tools</Heading>}
      {tools.map((tool, index) => {
        const id = text(tool["id"]);
        const rows: Row[] = [{ text: clip(text(tool["description"]), 90) }];
        for (const rule of guardrails.filter((item) => Array.isArray(item["tool_ids"]) && item["tool_ids"].includes(id))) {
          rows.push({ text: `limited by: ${clip(text(rule["rule"]), 50)}`, link: true });
        }
        for (const flow of workflows) {
          const steps = Array.isArray(flow["steps"]) ? flow["steps"].filter(isRecord) : [];
          if (steps.some((step) => text(step["tool_id"]) === id)) rows.push({ text: `used in: ${text(flow["name"])}`, link: true });
        }
        return <Card key={`${id}-${index}`} title={text(tool["name"]) || "Tool"} tag={pretty(tool["kind"])} rows={rows} />;
      })}
      {guardrails.length > 0 && (
        <>
          <Heading>Guardrails</Heading>
          <Card title="Rules" rows={guardrails.map((rule) => ({ text: parts([pretty(rule["type"]), clip(text(rule["rule"]), 80)]) }))} />
        </>
      )}
      {workflows.length > 0 && <Heading>Workflows</Heading>}
      {workflows.map((flow, index) => {
        const steps = Array.isArray(flow["steps"]) ? flow["steps"].filter(isRecord) : [];
        const rows: Row[] = [];
        if (text(flow["when"]) !== "") rows.push({ text: `when ${clip(text(flow["when"]), 80)}` });
        steps.forEach((step, stepIndex) => {
          rows.push({ text: `${stepIndex + 1}. ${clip(text(step["instruction"]), 80)}` });
          const toolName = toolNames.get(text(step["tool_id"]));
          if (toolName !== undefined && toolName !== "") rows.push({ text: toolName, link: true });
        });
        return (
          <Card key={`${text(flow["id"])}-${index}`} title={text(flow["name"]) || "Workflow"} tag={`${steps.length} steps`} rows={rows} />
        );
      })}
      {list(doc, "handoffs").length > 0 && (
        <>
          <Heading>Handoffs</Heading>
          <Card
            title="When to hand over"
            rows={list(doc, "handoffs").map((handoff) => ({
              text: `${clip(text(handoff["condition"]), 60)} to ${pretty(handoff["target"])}${text(handoff["target_name"]) === "" ? "" : ` (${text(handoff["target_name"])})`}`,
              link: true,
            }))}
          />
        </>
      )}
    </>
  );
}

function KindDiagram({ doc, kind }: { doc: Rec; kind: string }) {
  switch (kind) {
    case "website":
      return <WebsiteDiagram doc={doc} />;
    case "automation":
      return <AutomationDiagram doc={doc} />;
    case "agent":
      return <AgentDiagram doc={doc} />;
    case "app":
      return <AppDiagram doc={doc} />;
    case "website_app":
      return (
        <>
          <Heading>Website (Next.js)</Heading>
          <WebsiteDiagram doc={doc} withIntegrations={false} />
          <Heading>Mobile app (React Native)</Heading>
          <AppDiagram doc={doc} />
        </>
      );
    case "web_platform":
      return (
        <>
          <Heading>Website (Next.js)</Heading>
          <WebsiteDiagram doc={doc} withIntegrations={false} />
          <Heading>Data and API (Node.js Express)</Heading>
          <AppDiagram doc={doc} />
        </>
      );
    default:
      return null;
  }
}

export function DiagramView({ blueprint, kind }: { blueprint: unknown; kind: string | null }) {
  if (kind === null || !isRecord(blueprint)) {
    return (
      <p className="rounded-xl border p-4 text-sm text-muted-foreground">
        This project uses the older format, so there is no diagram. Open the Details tab to see it.
      </p>
    );
  }
  const stats = blueprintStats(blueprint, kind);
  return (
    <div className="flex flex-col gap-3">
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
      <KindDiagram doc={blueprint} kind={kind} />
    </div>
  );
}
