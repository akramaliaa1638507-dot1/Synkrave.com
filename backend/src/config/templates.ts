import { FREE_TEMPLATE_ID, type MembershipTier } from "../db/schema";
import { tierAtLeast } from "./plans";

/**
 * Template registry. This is the only place templates are defined.
 *
 * Rules the backend enforces from this file:
 * - The client sends a template id, never a prompt, for `fixed` templates. The prompt
 *   comes from here. This is what stops a free account from running arbitrary text
 *   through a fixed template's slot.
 * - `freeform` templates (only `custom`) accept the person's own text.
 * - `minTier` exists on every template but is currently "free" on all of them — no
 *   template is tier-gated anymore. What differs by tier is purely how many runs an
 *   account gets (plan limits in config/plans.ts, enforced by lib/generationQuota.ts and
 *   lib/tokenWallet.ts for paid tiers, and a single-lifetime-run unique index at the
 *   database level for free). `checkTemplateAccess`'s "requires_upgrade" branch and the
 *   frontend's `locked`/lock-icon UI (frontend/components/BlueprintCatalog.tsx) are
 *   consequently dead in practice right now — they still work correctly and will light up
 *   again the moment any template's minTier is raised above "free", but until then they
 *   will never actually fire. This is intentional, not a bug: if template-level tier
 *   gating is reintroduced later (e.g. an Enterprise-only template), the mechanism is
 *   already here and does not need to be rebuilt.
 *
 * Tags use lowercase kebab-case industry terms so they can drive search and filters.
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
    id: "ecommerce-store",
    title: "E-commerce Store",
    summary: "Catalog, variants, carts, checkout, orders and reviews.",
    domain: "ecommerce",
    tags: ["e-commerce", "catalog", "checkout", "payments", "reviews"],
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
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
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design the database for logistics and supply chain: customers and orders, shipments and packages, carriers and vehicles, drivers, routes and stops, warehouses, tracking events and proof of delivery.",
    icon: "truck",
  },
  {
    id: "custom",
    title: "Custom Blueprint",
    summary: "Describe your own system in plain language.",
    domain: "custom",
    tags: ["custom", "freeform"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "edit-3",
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
  }

  // Every template is now minTier: "free" — the free tier is no longer restricted to one
  // specific template, only to one lifetime run total (enforced by the database, see
  // generation_history_one_free_per_user_uidx in db/schema/index.ts). What used to be
  // validated here — "exactly one free template, and it must be fixed-prompt" — no longer
  // applies: there isn't a single quarantined free template anymore, and the freeform
  // "custom" template being free is deliberate, not a bug. The one thing still worth
  // guaranteeing at boot is that FREE_TEMPLATE_ID genuinely exists in the registry, since
  // other code (db/schema/index.ts's doc comments, and historical data in
  // generation_history) still references it by that id.
  const defaultTemplate = templates.find((template) => template.id === FREE_TEMPLATE_ID);
  if (defaultTemplate === undefined) {
    throw new Error(`Template registry: FREE_TEMPLATE_ID "${FREE_TEMPLATE_ID}" must exist as a template`);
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
