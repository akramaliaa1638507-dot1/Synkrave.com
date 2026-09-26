import { FREE_TEMPLATE_ID, type MembershipTier } from "../db/schema";
import { tierAtLeast } from "./plans";

/**
 * Template registry. This is the only place templates are defined.
 *
 * Rules the backend enforces from this file:
 * - The client sends a template id, never a prompt, for `fixed` templates. The prompt
 *   comes from here. This is what stops a free account from running arbitrary text
 *   through the free grocery template.
 * - `freeform` templates (only `custom`) accept the person's own text and are paid only.
 * - `minTier` decides access. The frontend `locked` flag is derived from it on the server.
 * - Exactly one template is free, and it must be FREE_TEMPLATE_ID. The database enforces
 *   the same rule on generation_history, so a bug here cannot hand out free runs.
 *
 * Tags use lowercase kebab-case industry terms so they can drive search and filters.
 *
 * Order matters here: this is the exact order the client grid renders in. "custom" is
 * placed second (right after the free template) so it reads as an immediately visible
 * option, not something buried at the end of a long list — it's also the template the
 * home screen defaults to selecting on load (see frontend/app/index.tsx).
 */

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

export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: FREE_TEMPLATE_ID,
    title: "Simple Grocery Store",
    summary: "Products, stock, orders and local delivery.",
    domain: "ecommerce",
    tags: ["e-commerce", "retail", "inventory", "orders", "delivery"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design the database for a simple grocery store with local delivery: customers and delivery addresses, product categories, products with price, unit and stock level, shopping carts, orders and order items, delivery slots and delivery status, and payments.",
    icon: "shopping-bag",
  },
  {
    id: "custom",
    title: "Custom Blueprint",
    summary: "Describe your own system in plain language.",
    domain: "custom",
    tags: ["custom", "freeform"],
    minTier: "starter",
    promptMode: "freeform",
    prompt: "",
    icon: "edit-3",
  },
  {
    id: "ecommerce-store",
    title: "E-commerce Store",
    summary: "Catalog, variants, carts, checkout, orders and reviews.",
    domain: "ecommerce",
    tags: ["e-commerce", "catalog", "checkout", "payments", "reviews"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for an online store: customers, addresses, categories, products with variants and prices, inventory levels, carts, checkout sessions, orders and order items, payments, refunds, shipments, discount codes and product reviews.",
    icon: "shopping-cart",
  },
  {
    id: "inventory",
    title: "Inventory Management",
    summary: "Items, warehouses, stock movements and purchasing.",
    domain: "logistics",
    tags: ["inventory", "warehouse", "suppliers", "purchasing", "stock-control"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for inventory management: items with SKUs and units, warehouses and bin locations, stock levels, stock movements and adjustments, suppliers, purchase orders and receipts, and low-stock alerts.",
    icon: "package",
  },
  {
    id: "service-booking",
    title: "Service Booking",
    summary: "Services, staff, business hours and appointments.",
    domain: "services",
    tags: ["booking", "scheduling", "appointments", "calendar", "staff"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a service booking business: customers, services with duration and price, staff members and their skills, weekly business hours and time off, appointments with status, cancellations and reminders, and payments.",
    icon: "calendar",
  },
  {
    id: "hr-payroll",
    title: "HR & Payroll",
    summary: "Company structure, employees, leave and payroll runs.",
    domain: "hr",
    tags: ["hr", "payroll", "employees", "org-structure", "leave-management"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for HR and payroll: companies and departments, positions and reporting lines, employees and contracts, attendance, leave types and leave requests, salary components, payroll runs and payslips.",
    icon: "briefcase",
  },
  {
    id: "real-estate",
    title: "Real Estate Listings",
    summary: "Properties, listings, agents, viewings and contracts.",
    domain: "real_estate",
    tags: ["real-estate", "listings", "agents", "viewings", "contracts"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a real estate platform: properties with features and photos, listings for sale or rent, agents and agencies, clients and inquiries, viewing appointments, offers, contracts and payments.",
    icon: "home",
  },
  {
    id: "lms",
    title: "Learning Management (LMS)",
    summary: "Courses, lessons, enrollments and grading.",
    domain: "education",
    tags: ["education", "lms", "courses", "enrollment", "grading"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a learning management system: users with roles, courses, modules and lessons, enrollments, assignments and submissions, quizzes and attempts, grades, certificates and course reviews.",
    icon: "book-open",
  },
  {
    id: "auth-identity",
    title: "Auth & OAuth Identity",
    summary: "Users, credentials, sessions, roles and OAuth accounts.",
    domain: "identity",
    tags: ["auth", "oauth", "rbac", "sessions", "security"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for authentication and authorization: users, password credentials, sessions and refresh tokens, roles and permissions, linked OAuth accounts, email verification and password reset tokens, API keys and an audit log.",
    icon: "key",
  },
  {
    id: "subscription-billing",
    title: "Subscription & Billing",
    summary: "Plans, subscriptions, invoices, usage and coupons.",
    domain: "saas",
    tags: ["saas", "billing", "subscriptions", "invoicing", "usage-metering"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for SaaS subscription billing: customers, products and plans with prices per currency, subscriptions and their status history, invoices and line items, payments and refunds, usage records, coupons and webhook events.",
    icon: "credit-card",
  },
  {
    id: "financial-ledger",
    title: "Financial Ledger & Analytics",
    summary: "Accounts, journal entries, budgets and reporting.",
    domain: "finance",
    tags: ["finance", "accounting", "ledger", "budgeting", "reporting"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a financial ledger and analytics system: chart of accounts, double-entry journal entries and lines, transactions, categories, budgets, recurring expenses, currencies and exchange rates, and monthly reporting snapshots.",
    icon: "bar-chart-2",
  },
  {
    id: "fintech-wallet",
    title: "FinTech Wallet & Payments",
    summary: "Wallets, transfers, limits and compliance checks.",
    domain: "finance",
    tags: ["fintech", "wallet", "payments", "kyc", "ledger"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a fintech wallet: users and KYC verification, wallets per currency, an immutable ledger of entries, transfers and their status, payment methods, transaction limits, fees and fraud flags.",
    icon: "dollar-sign",
  },
  {
    id: "healthcare-records",
    title: "Healthcare & Patient Records",
    summary: "Patients, providers, encounters and prescriptions.",
    domain: "healthcare",
    tags: ["healthcare", "patients", "appointments", "records", "prescriptions"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for a clinic management system: patients and contacts, providers and specialties, appointments, encounters and clinical notes, diagnoses, prescriptions and medications, lab orders and results, insurance and billing codes.",
    icon: "heart",
  },
  {
    id: "logistics-supply-chain",
    title: "Logistics & Supply Chain",
    summary: "Shipments, carriers, routes and tracking events.",
    domain: "logistics",
    tags: ["logistics", "shipping", "tracking", "supply-chain", "fleet"],
    minTier: "starter",
    promptMode: "fixed",
    prompt:
      "Design the database for logistics and supply chain: customers and orders, shipments and packages, carriers and vehicles, drivers, routes and stops, warehouses, tracking events and proof of delivery.",
    icon: "truck",
  },
];

/* -------------------------------------------------------------------------- */
/* Load-time invariants: a broken registry must fail at boot, not in production */
/* -------------------------------------------------------------------------- */

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TAG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function assertRegistry(templates: readonly TemplateDefinition[]): void {
  const domainIds = new Set<string>(TEMPLATE_DOMAINS.map((domain) => domain.id));
  const seen = new Set<string>();

  for (const template of templates) {
    if (!ID_PATTERN.test(template.id)) {
      throw new Error(`Template registry: invalid id "${template.id}"`);
    }
    if (seen.has(template.id)) {
      throw new Error(`Template registry: duplicate id "${template.id}"`);
    }
    seen.add(template.id);

    if (!domainIds.has(template.domain)) {
      throw new Error(`Template registry: "${template.id}" has an unknown domain`);
    }
    if (template.tags.length < 1 || template.tags.length > 6) {
      throw new Error(`Template registry: "${template.id}" must have between 1 and 6 tags`);
    }
    if (new Set(template.tags).size !== template.tags.length || !template.tags.every((tag) => TAG_PATTERN.test(tag))) {
      throw new Error(`Template registry: "${template.id}" has an invalid or duplicate tag`);
    }
    if (template.promptMode === "fixed" && template.prompt.trim() === "") {
      throw new Error(`Template registry: fixed template "${template.id}" needs a prompt`);
    }
    if (template.promptMode === "freeform" && template.minTier === "free") {
      throw new Error(`Template registry: freeform template "${template.id}" cannot be free`);
    }
  }

  const free = templates.filter((template) => template.minTier === "free");
  if (free.length !== 1 || free[0]?.id !== FREE_TEMPLATE_ID) {
    throw new Error(`Template registry: exactly one template may be free and it must be "${FREE_TEMPLATE_ID}"`);
  }
  if (free[0]?.promptMode !== "fixed") {
    throw new Error("Template registry: the free template must use a fixed prompt");
  }
}

assertRegistry(TEMPLATES);

const TEMPLATE_BY_ID: ReadonlyMap<string, TemplateDefinition> = new Map(
  TEMPLATES.map((template) => [template.id, template]),
);

/* -------------------------------------------------------------------------- */
/* Lookups and access rules                                                   */
/* -------------------------------------------------------------------------- */

export function getTemplate(id: unknown): TemplateDefinition | undefined {
  return typeof id === "string" ? TEMPLATE_BY_ID.get(id) : undefined;
}

export type TemplateAccess =
  | { allowed: true; template: TemplateDefinition }
  | { allowed: false; reason: "unknown_template" }
  | {
      allowed: false;
      reason: "requires_upgrade";
      template: TemplateDefinition;
      requiredTier: MembershipTier;
    };

/** The only function that decides whether a tier may run a template. */
export function checkTemplateAccess(templateId: unknown, tier: MembershipTier): TemplateAccess {
  const template = getTemplate(templateId);
  if (template === undefined) {
    return { allowed: false, reason: "unknown_template" };
  }
  if (!tierAtLeast(tier, template.minTier)) {
    return { allowed: false, reason: "requires_upgrade", template, requiredTier: template.minTier };
  }
  return { allowed: true, template };
}

export type PromptResolution =
  | { ok: true; prompt: string }
  | { ok: false; reason: "prompt_required" | "prompt_too_long" };

// NUL and other control characters (tab, line feed and carriage return are kept).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// Valid surrogate pairs first, then any lone surrogate. Postgres rejects lone surrogates.
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;

/**
 * Decides the prompt that goes to the model.
 * Fixed templates ignore whatever the client sent. Freeform templates use the cleaned client text.
 */
export function resolvePrompt(template: TemplateDefinition, userPrompt: unknown): PromptResolution {
  if (template.promptMode === "fixed") {
    return { ok: true, prompt: template.prompt };
  }

  if (typeof userPrompt !== "string") {
    return { ok: false, reason: "prompt_required" };
  }

  const cleaned = userPrompt
    .replace(SURROGATES, (match) => (match.length === 2 ? match : ""))
    .replace(CONTROL_CHARS, "")
    .trim();

  if (cleaned === "") {
    return { ok: false, reason: "prompt_required" };
  }
  if (cleaned.length > MAX_CUSTOM_PROMPT_CHARS) {
    return { ok: false, reason: "prompt_too_long" };
  }
  return { ok: true, prompt: cleaned };
}

/* -------------------------------------------------------------------------- */
/* Client-facing projection                                                   */
/* -------------------------------------------------------------------------- */

export interface PublicTemplate {
  id: string;
  title: string;
  summary: string;
  domain: TemplateDomain;
  tags: readonly string[];
  minTier: MembershipTier;
  promptMode: PromptMode;
  icon: string;
  locked: boolean;
}

/** Everything the client needs to draw the catalog. The seed prompt is never included. */
export function listPublicTemplates(tier: MembershipTier): PublicTemplate[] {
  return TEMPLATES.map((template) => ({
    id: template.id,
    title: template.title,
    summary: template.summary,
    domain: template.domain,
    tags: [...template.tags],
    minTier: template.minTier,
    promptMode: template.promptMode,
    icon: template.icon,
    locked: !tierAtLeast(tier, template.minTier),
  }));
    }
