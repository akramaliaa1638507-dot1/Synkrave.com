import type { TemplateDefinition } from "../template-types";

/**
 * Mobile app blueprint templates. Each prompt describes the app to plan, in plain language.
 * The structure rules (screens, blocks, models, endpoints) and the fixed stack (React Native with
 * Expo, Node.js Express backend) live in lib/kind-prompts, not here.
 * Ids are stored in generation_history.template_id, so they never change.
 */
export const APP_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "salon-booking-app",
    title: "Salon Booking App",
    summary: "Browse services, pick a time slot, book and manage appointments.",
    category: "app",
    domain: "services",
    tags: ["booking", "appointments", "mobile", "local-business"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for a hair salon: customers sign in, browse services and stylists, pick an available time slot, book and cancel appointments, see their upcoming and past bookings, and get a reminder before each visit. Staff can see the day's schedule and block out time.",
    icon: "calendar",
  },
  {
    id: "food-delivery-app",
    title: "Food Delivery App",
    summary: "Menus, cart, checkout and live order tracking.",
    category: "app",
    domain: "ecommerce",
    tags: ["delivery", "orders", "mobile", "food"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for a restaurant that delivers: customers browse the menu by category, add items to a cart, pay at checkout, choose a delivery address and track the order status until it arrives. They can reorder past orders and save favourite dishes.",
    icon: "truck",
  },
  {
    id: "fitness-tracker-app",
    title: "Fitness Tracker App",
    summary: "Workouts, progress, goals and weekly stats.",
    category: "app",
    domain: "healthcare",
    tags: ["fitness", "tracking", "mobile", "health"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for tracking workouts: people choose or build a workout plan, log sets and repetitions during a session, record body measurements, set weekly goals and see progress charts and a history of past workouts.",
    icon: "heart",
  },
  {
    id: "custom-app",
    title: "Custom Mobile App Blueprint",
    summary: "Describe the app you want to build.",
    category: "app",
    domain: "custom",
    tags: ["custom", "freeform", "app"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "smartphone",
  },
];
