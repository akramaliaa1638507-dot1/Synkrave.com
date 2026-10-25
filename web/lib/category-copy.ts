import type { BlueprintKind } from "@/lib/api/templates";

/**
 * Words the app shows per blueprint category. The server owns which categories exist and what
 * their templates are. This file only holds the short tab labels and the prompt hints.
 * Ported from frontend/constants/categoryCopy.ts. The Agent tab is now called "AI Agent".
 */
export interface CategoryCopy {
  tab: string;
  subtitle: string;
  placeholder: string;
  examples: readonly string[];
}

export const CATEGORY_COPY: Record<BlueprintKind, CategoryCopy> = {
  website: {
    tab: "Website",
    subtitle: "Describe the site you want. We'll plan its pages, sections and forms.",
    placeholder: "Describe the website you want to build...",
    examples: [
      "Landing page for a neighbourhood bakery",
      "Portfolio site for a freelance photographer",
      "Booking site for a small yoga studio",
      "Product page for a budgeting app",
    ],
  },
  automation: {
    tab: "Automation",
    subtitle: "Describe the workflow. We'll plan its trigger, steps, apps and error handling.",
    placeholder: "Describe the workflow you want to automate...",
    examples: [
      "Send new form leads to a CRM and Slack",
      "Weekly sales report emailed to the team",
      "Flag overdue invoices and remind clients",
      "Sort support emails and assign them by topic",
    ],
  },
  agent: {
    tab: "AI Agent",
    subtitle: "Describe the assistant. We'll plan its role, tools, guardrails and handoffs.",
    placeholder: "Describe the AI agent you want to build...",
    examples: [
      "Support agent for an online clothing store",
      "Receptionist that books dental appointments",
      "Internal HR assistant that answers policy questions",
      "Sales assistant that qualifies inbound leads",
    ],
  },
};
