import type { BlueprintKind } from "@/lib/api";

/**
 * Words the app shows per blueprint category. The server owns which categories exist and what
 * their templates are (GET /api/templates). This file only holds the short labels and the prompt
 * hints that don't belong in that response.
 */

export interface CategoryCopy {
  /** Short enough for a tab on a phone. */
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
  app: {
    tab: "App",
    subtitle: "Describe the app. We'll plan its screens, data and API routes (React Native with Expo).",
    placeholder: "Describe the mobile app you want to build...",
    examples: [
      "Booking app for a barber shop",
      "Habit tracker with daily reminders",
      "Delivery app for a local bakery",
      "Study planner for university students",
    ],
  },
  website_app: {
    tab: "Website + App",
    subtitle: "Describe the product. We'll plan a Next.js website and a mobile app that share one backend.",
    placeholder: "Describe the website and the app you want to build...",
    examples: [
      "Gym with a public site and a members app",
      "Clinic site with a patient appointments app",
      "Restaurant site with an ordering app",
      "Online school with a course site and a learning app",
    ],
  },
  web_platform: {
    tab: "Web Platform",
    subtitle: "Describe the website with sign-in and data. We'll plan its pages, data and API (no mobile app).",
    placeholder: "Describe the website with login you want to build...",
    examples: [
      "Members-only gym site with class booking",
      "Customer portal where clients sign in to see invoices",
      "Property listings site with agent accounts",
      "Booking portal for a salon with staff and customer logins",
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
