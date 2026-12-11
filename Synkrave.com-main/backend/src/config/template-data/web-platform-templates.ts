import type { TemplateDefinition } from "../template-types";

/**
 * Web platform blueprint templates. Each prompt describes a website where people sign in and use
 * stored data, with no mobile app. The structure rules and the fixed stack (Next.js website, one
 * Node.js Express backend) live in lib/kind-prompts, not here.
 * Ids are stored in generation_history.template_id, so they never change.
 */
export const WEB_PLATFORM_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "members-club-portal",
    title: "Members Club Website",
    summary: "A public site plus a members area to book classes.",
    category: "web_platform",
    domain: "services",
    tags: ["membership", "members", "login", "website"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a gym or club website with a members area, served by one backend. The public pages show classes, trainers, pricing and a join form. Members sign in to see their membership, book and cancel classes and update their profile. Staff sign in to manage classes, bookings and members.",
    icon: "users",
  },
  {
    id: "service-booking-portal",
    title: "Service Booking Portal",
    summary: "Customers sign in to book and manage appointments.",
    category: "web_platform",
    domain: "services",
    tags: ["booking", "appointments", "login", "website"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a service business where customers book online, served by one backend. The public pages show services, prices, staff and a contact form. Customers sign in to book, reschedule and cancel appointments and see their history. Staff sign in to manage the calendar, the services and the customers.",
    icon: "calendar",
  },
  {
    id: "property-listings-portal",
    title: "Property Listings Website",
    summary: "Search listings, with accounts for agents and an admin.",
    category: "web_platform",
    domain: "real_estate",
    tags: ["listings", "property", "login", "website"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a property listings website served by one backend. Visitors search listings by city, price and type and send an enquiry. Agents sign in to add and edit listings with photos and to answer enquiries. An admin approves listings and manages agents.",
    icon: "home",
  },
  {
    id: "custom-web-platform",
    title: "Custom Web Platform Blueprint",
    summary: "Describe the website with login and data you want to build.",
    category: "web_platform",
    domain: "custom",
    tags: ["custom", "freeform", "web-platform"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "monitor",
  },
];
