import type { MembershipTier } from "../db/schema";

/**
 * Types and fixed lists shared by the template registry (config/templates.ts) and the
 * per-category data files (config/template-data/*.ts). They live in their own file so the
 * data files never import templates.ts back, which would be a circular import.
 *
 * Categories are the kinds of blueprint Synkrave generates. The ids match the
 * `kind` values of the v2 blueprints (website, automation, agent, app, website_app, web_platform).
 * Domains are the industry a template is about. They stay as a secondary label.
 */

export const TEMPLATE_CATEGORIES = [
  {
    id: "website",
    label: "Website Blueprint",
    summary: "Pages, sections, forms and a content plan for a public website.",
    icon: "globe",
  },
  {
    id: "web_platform",
    label: "Web Platform Blueprint",
    summary: "A website where people sign in to use their own data, such as portals and member areas.",
    icon: "monitor",
  },
  {
    id: "website_app",
    label: "Web + App Blueprint",
    summary: "A web platform with sign-in and dashboards, plus a phone app that shares the same data.",
    icon: "layers",
  },
  {
    id: "app",
    label: "Mobile App Blueprint",
    summary: "Screens, data and sign-in for an iPhone and Android app.",
    icon: "smartphone",
  },
  {
    id: "agent",
    label: "AI Agent Blueprint",
    summary: "Role, tools, limits and handoffs for an AI assistant.",
    icon: "cpu",
  },
  {
    id: "automation",
    label: "AI Automation Blueprint",
    summary: "Triggers, steps, apps and error handling for a workflow that runs by itself.",
    icon: "repeat",
  },
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]["id"];

export const TEMPLATE_DOMAINS = [
  { id: "ecommerce", label: "E-commerce & Retail" },
  { id: "saas", label: "SaaS & Billing" },
  { id: "identity", label: "Identity & Access" },
  { id: "finance", label: "Finance & Payments" },
  { id: "healthcare", label: "Healthcare" },
  { id: "logistics", label: "Logistics & Supply Chain" },
  { id: "education", label: "Education" },
  { id: "real_estate", label: "Real Estate" },
  { id: "hr", label: "HR & Corporate" },
  { id: "services", label: "Services & Booking" },
  { id: "custom", label: "Custom" },
] as const;

export type TemplateDomain = (typeof TEMPLATE_DOMAINS)[number]["id"];

export type PromptMode = "fixed" | "freeform";

export interface TemplateDefinition {
  /** Stable slug. Stored in generation_history.template_id, so never rename a shipped id. */
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  /** Which kind of blueprint this template produces. */
  readonly category: TemplateCategory;
  readonly domain: TemplateDomain;
  readonly tags: readonly string[];
  readonly minTier: MembershipTier;
  readonly promptMode: PromptMode;
  /** Server-side seed prompt for `fixed` templates. Empty for `freeform`. Never sent to clients. */
  readonly prompt: string;
  /** Feather icon name, used by the client only for display. */
  readonly icon: string;
}

export const MAX_CUSTOM_PROMPT_CHARS = 1000;
