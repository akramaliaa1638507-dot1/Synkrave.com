import type { TemplateDefinition } from "../template-types";

/**
 * AI Agent blueprint templates. Each prompt describes an assistant: who it helps, what it
 * can do and where it must stop. The structure rules (tools, guardrails, handoffs) live in
 * lib/kind-prompts, not here. Ids never change once shipped.
 */
export const AGENT_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "service-booking",
    title: "Booking Assistant Agent",
    summary: "Answers questions and books, moves or cancels appointments.",
    category: "agent",
    domain: "services",
    tags: ["booking", "scheduling", "appointments", "customer-support"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design an AI agent that works as a booking assistant for a service business: it answers questions about services, prices and opening hours, checks staff availability, books appointments, reschedules and cancels them, sends reminders, and hands the conversation to a human for complaints, special requests or anything it cannot confirm.",
    icon: "calendar",
  },
  {
    id: "lms",
    title: "AI Course Tutor Agent",
    summary: "Guides learners through course material and assignments.",
    category: "agent",
    domain: "education",
    tags: ["education", "tutoring", "courses", "learning"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design an AI agent that acts as a tutor for an online course: it explains lesson material, answers learner questions using the course content, suggests practice questions, gives hints on assignments without giving away the answers, tracks what the learner has covered, and hands off to the instructor when a question is outside the course or a learner asks for a grade review.",
    icon: "book-open",
  },
  {
    id: "auth-identity",
    title: "Account Access Support Agent",
    summary: "Helps users with sign-in, resets and security questions.",
    category: "agent",
    domain: "identity",
    tags: ["auth", "security", "support", "account-recovery"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design an AI agent that supports users with sign-in and account security: it explains how to sign in and reset a password, helps with email verification and linked social accounts, checks whether an account is locked, starts a password reset email only after the user is verified, never asks for or repeats passwords or codes, and hands off to a human security team for suspected account takeover or lost access to the recovery email.",
    icon: "key",
  },
  {
    id: "fintech-wallet",
    title: "Wallet Support & Fraud Triage Agent",
    summary: "Explains payments and limits, and flags suspicious activity.",
    category: "agent",
    domain: "finance",
    tags: ["fintech", "wallet", "support", "fraud"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Design an AI agent for a digital wallet company: it explains transfers, fees and limits, looks up the status of a payment, helps users understand declined transactions, and flags suspicious activity for review. It never moves money on its own. Refunds, account freezes and limit changes need human approval, and urgent fraud reports are handed off immediately.",
    icon: "dollar-sign",
  },
  {
    id: "custom-agent",
    title: "Custom AI Agent Blueprint",
    summary: "Describe the assistant you want to build.",
    category: "agent",
    domain: "custom",
    tags: ["custom", "freeform", "agent"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "cpu",
  },
  {
    id: "order-status-agent",
    title: "Order Status Agent",
    summary: "Answers where an order is, from the order system, and hands off returns.",
    category: "agent",
    domain: "ecommerce",
    tags: ["orders", "customer-support", "tracking", "returns"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an AI assistant for an online shop's customers. It answers questions about where an order is by looking up the order number and the email used at checkout, and it shares the tracking link and the expected delivery date. It never shows full card details or another customer's order. For damaged or missing items, it collects the order number, a short description and photos, creates a return ticket, and hands the case to the support team. It stays polite, uses plain language, and says clearly when it does not know something.",
    icon: "package",
  },
  {
    id: "lead-qualifier-agent",
    title: "Lead Qualifier Agent",
    summary: "Asks a few questions on the website and passes good leads to sales.",
    category: "agent",
    domain: "services",
    tags: ["sales", "leads", "qualification", "chat"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an AI assistant on a services company's website. It greets visitors, asks what they need, their company size, their budget range and their timeline, one question at a time. It scores the answers against the company's ideal-client rules. Strong matches get a booking link for a call with sales. Other visitors get a helpful answer and a link to the resource page. It never promises a price or a result it cannot guarantee, and it stores the answers with the visitor's consent.",
    icon: "users",
  },
  {
    id: "customer-faq-agent",
    title: "Customer FAQ Agent",
    summary: "Answers common questions from the help centre and hands off the rest.",
    category: "agent",
    domain: "services",
    tags: ["faq", "customer-support", "help-centre", "chat"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an AI assistant that answers customers' questions using only the business's published help articles, pricing page and policies. It gives short answers with a link to the source article. If the answer is not in those sources, it says so and offers to open a support ticket with the question. It never invents prices, dates or promises, and it escalates any complaint about a refund or a safety problem to a person straight away. It keeps a friendly, plain tone.",
    icon: "message-circle",
  },
  {
    id: "hr-policy-assistant-agent",
    title: "Internal HR Policy Assistant",
    summary: "Answers staff questions about leave, benefits and company policy.",
    category: "agent",
    domain: "hr",
    tags: ["hr", "policy", "staff", "internal"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an internal AI assistant for a company's staff. It answers questions about leave, public holidays, benefits, expense claims and workplace policies, using only the official policy documents it is given, and quotes the section it used. For personal matters such as a salary dispute, a medical case or a complaint about a manager, it does not answer. It explains who to contact (HR partner or manager) and how to book a confidential meeting. It states clearly when a policy is unclear.",
    icon: "users",
  },
];
