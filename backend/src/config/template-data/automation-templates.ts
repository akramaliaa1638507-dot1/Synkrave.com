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
  {
    id: "invoice-reminder-automation",
    title: "Invoice Reminder Automation",
    summary: "Watches unpaid invoices and sends reminders on a schedule.",
    category: "automation",
    domain: "finance",
    tags: ["invoices", "reminders", "accounts-receivable", "finance"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation that watches the list of issued invoices every morning. When an invoice is 7 days past due, it sends a friendly reminder email to the client with the invoice number, amount and a payment link. At 14 days it sends a second, firmer reminder and notifies the finance owner. At 30 days it flags the invoice for review and stops further automatic emails. Mark an invoice as paid and the automation stops for it at once. Log every message sent, and never send the same reminder twice in one day. This automation runs unattended.",
    icon: "dollar-sign",
  },
  {
    id: "new-lead-routing-automation",
    title: "New Lead Routing Automation",
    summary: "Assigns each new form lead to the right person and tells them.",
    category: "automation",
    domain: "saas",
    tags: ["leads", "crm", "routing", "sales"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation that runs whenever a new lead arrives from a website form. It reads the lead's company size and the product they asked about, picks the sales owner for that region and size from a simple rule table, creates the lead in the CRM with the source and the first note, and sends the owner a short message with the lead's details. If no owner matches, it sends the lead to a shared inbox. If the CRM is down, it retries three times and then sends an alert, so no lead is lost.",
    icon: "users",
  },
  {
    id: "support-email-triage-automation",
    title: "Support Email Triage Automation",
    summary: "Reads incoming support emails, tags them and routes them to the right team.",
    category: "automation",
    domain: "saas",
    tags: ["support", "email", "triage", "helpdesk"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an automation that reads each new email sent to the support inbox. It identifies the topic (billing, technical problem, account access, feature request, other) and the urgency from the wording and any words like urgent or cannot access. It tags the email, sends it to the matching team queue, and sends the customer an automatic reply with the ticket number and the expected response time. Emails that look like spam or contain no clear request go to a review folder. Anything marked urgent also alerts the on-call person within five minutes. This automation runs unattended.",
    icon: "mail",
  },
];
