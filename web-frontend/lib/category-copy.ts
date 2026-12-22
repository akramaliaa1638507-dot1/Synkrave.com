import type { BlueprintKind } from "@/lib/api/templates";

/**
 * Words the app shows per blueprint category. The server owns which categories exist and what
 * their templates are. This file only holds the short tab labels and the prompt hints.
 * Ported from mobile-app/constants/categoryCopy.ts. The Agent tab is now called "AI Agent".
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
    examples: [],
  },
  automation: {
    tab: "Automation",
    subtitle: "Describe the workflow. We'll plan its trigger, steps, apps and error handling.",
    placeholder: "Describe the workflow you want to automate...",
    examples: [],
  },
  agent: {
    tab: "AI Agent",
    subtitle: "Describe the assistant. We'll plan its role, tools, guardrails and handoffs.",
    placeholder: "Describe the AI agent you want to build...",
    examples: [],
  },
  app: {
    tab: "App",
    subtitle: "Describe the app. We'll plan its screens, data and API routes (React Native with Expo).",
    placeholder: "Describe the mobile app you want to build...",
    examples: [],
  },
  website_app: {
    tab: "Website + App",
    subtitle: "Describe the product. We'll plan a Next.js website and a mobile app that share one backend.",
    placeholder: "Describe the website and the app you want to build...",
    examples: [],
  },
  web_platform: {
    tab: "Web Platform",
    subtitle: "Describe the website with sign-in and data. We'll plan its pages, data and API (no mobile app).",
    placeholder: "Describe the website with login you want to build...",
    examples: [],
  },
};
