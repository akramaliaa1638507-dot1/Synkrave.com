import type { TemplateDefinition } from "../template-types";

/**
 * AI Automation blueprint templates. Each prompt describes a workflow that starts from an
 * event and runs steps across apps. The structure rules (triggers, steps, error policies)
 * live in lib/kind-prompts, not here. Ids never change once shipped.
 */
export const AUTOMATION_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "inventory",
    title: "Low-Stock Reorder Automation",
    summary: "Watches stock levels and raises purchase orders for approval.",
    category: "automation",
    domain: "logistics",
    tags: ["inventory", "purchasing", "stock-control", "alerts"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation for inventory control: every morning check stock levels in the inventory sheet or system, find items below their reorder point, group them by supplier, draft a purchase order for each supplier, send it to a manager for approval, email the approved order to the supplier, record the order, and alert the team when a supplier does not confirm.",
    icon: "package",
  },
  {
    id: "hr-payroll",
    title: "Leave Approval & Payroll Prep Automation",
    summary: "Routes leave requests and prepares the monthly payroll input.",
    category: "automation",
    domain: "hr",
    tags: ["hr", "payroll", "leave-management", "approvals"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation for HR: when an employee submits a leave request, check their leave balance, send it to their manager for approval, update the leave calendar and balance, and notify the employee and payroll. On the last working day of each month, collect approved leave and attendance, prepare the payroll input file, and send it to the payroll manager for sign-off before anything is paid.",
    icon: "briefcase",
  },
  {
    id: "subscription-billing",
    title: "Failed Payment Recovery Automation",
    summary: "Retries, reminds and downgrades when subscription payments fail.",
    category: "automation",
    domain: "saas",
    tags: ["saas", "billing", "dunning", "subscriptions"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation for SaaS subscription billing: when a payment fails, retry it on a schedule, email the customer a link to update their payment method, notify the account owner before the last retry, pause or downgrade the subscription if payment is still not received, and record each step in the billing log. Also send a renewal reminder a few days before each renewal.",
    icon: "credit-card",
  },
  {
    id: "logistics-supply-chain",
    title: "Shipment Tracking & Delay Alerts Automation",
    summary: "Turns carrier updates into status changes and customer alerts.",
    category: "automation",
    domain: "logistics",
    tags: ["logistics", "shipping", "tracking", "notifications"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation for a logistics company: when a carrier sends a tracking update, match it to the order, update the shipment status, notify the customer at key milestones, detect shipments running late against the promised date, alert the operations team with the order details, and store the proof of delivery when the shipment is delivered.",
    icon: "truck",
  },
  {
    id: "financial-ledger",
    title: "Month-End Close Automation",
    summary: "Imports bank data, reconciles, drafts entries and reports.",
    category: "automation",
    domain: "finance",
    tags: ["finance", "accounting", "reconciliation", "reporting"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation for month-end accounting: import the bank transactions, categorize them with rules and flag unclear ones for review, match them to invoices and bills, draft the journal entries, send them to an accountant for approval, post the approved entries, and produce a monthly summary report for the business owner.",
    icon: "bar-chart-2",
  },
  {
    id: "custom-automation",
    title: "Custom Automation Blueprint",
    summary: "Describe a workflow you want to automate.",
    category: "automation",
    domain: "custom",
    tags: ["custom", "freeform", "automation"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "repeat",
  },
];
