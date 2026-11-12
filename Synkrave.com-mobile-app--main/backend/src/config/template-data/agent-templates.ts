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
];
