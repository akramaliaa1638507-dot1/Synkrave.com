import type { BlueprintKind } from "@/lib/api";

/**
 * Words the app shows per blueprint category. The server owns which categories exist and what
 * their templates are (GET /api/templates). This file only holds the short labels and the prompt
 * hints that don't belong in that response.
 */

export interface CategoryCopy {
  /** Short enough for a three-way tab on a phone. */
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
    tab: "Agent",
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

/** Used when the server is too old to send categories: the original database-blueprint wording. */
export const LEGACY_COPY: Omit<CategoryCopy, "tab"> = {
  subtitle: "Describe what you want to build. We'll shape the first version for you.",
  placeholder: "Describe your database system or schema...",
  examples: [
    "Gym memberships with class booking",
    "Recipes with weekly meal plans",
    "Habit tracker with daily streaks",
    "Freelance invoicing with clients and payments",
  ],
};
