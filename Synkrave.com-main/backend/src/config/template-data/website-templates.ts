import { FREE_TEMPLATE_ID } from "../../db/schema";
import type { TemplateDefinition } from "../template-types";

/**
 * Website blueprint templates. Each prompt describes the site to plan, in plain language.
 * The structure rules (pages, sections, forms) live in lib/kind-prompts, not here.
 * Ids are stored in generation_history.template_id, so they never change.
 */
export const WEBSITE_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: FREE_TEMPLATE_ID,
    title: "Local Grocery Store Website",
    summary: "Categories, weekly deals, delivery info and an order form.",
    category: "website",
    domain: "ecommerce",
    tags: ["e-commerce", "retail", "delivery", "local-business"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a neighborhood grocery store that offers local delivery: a home page, product category pages, a weekly deals page, a page explaining how delivery works with delivery areas and time slots, an order or enquiry form, store location and opening hours, an about page and a contact page.",
    icon: "shopping-bag",
  },
  {
    id: "ecommerce-store",
    title: "E-commerce Store Website",
    summary: "Home, collections, product pages, checkout and support pages.",
    category: "website",
    domain: "ecommerce",
    tags: ["e-commerce", "storefront", "catalog", "checkout"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan the website for an online store that sells its own products: a home page, collection pages, a product page with variants, reviews and shipping details, a cart and checkout, an order tracking page, returns and shipping policy pages, an FAQ, and about and contact pages. Payments and shipping are handled by outside services.",
    icon: "shopping-cart",
  },
  {
    id: "real-estate",
    title: "Real Estate Agency Website",
    summary: "Listings, property pages, agents and viewing requests.",
    category: "website",
    domain: "real_estate",
    tags: ["real-estate", "listings", "agents", "lead-generation"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a real estate agency: a home page with featured listings, pages for properties for sale and for rent, a property detail page, agent profiles, a viewing request form, a property valuation request page, neighborhood guides, testimonials, and about and contact pages.",
    icon: "home",
  },
  {
    id: "healthcare-records",
    title: "Medical Clinic Website",
    summary: "Services, doctors, appointment requests and patient info.",
    category: "website",
    domain: "healthcare",
    tags: ["healthcare", "clinic", "appointments", "patient-info"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a medical clinic: a home page, a page for each specialty or service, doctor profiles, an appointment request form, patient information such as what to bring and which insurance is accepted, opening hours and location, a patient FAQ, a privacy notice page, and a contact page. The website must not collect medical records or diagnoses. Clinical details stay in the clinic's own systems.",
    icon: "heart",
  },
  {
    id: "custom",
    title: "Custom Website Blueprint",
    summary: "Describe your own website in plain language.",
    category: "website",
    domain: "custom",
    tags: ["custom", "freeform", "website"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "edit-3",
  },
];
