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
    id: "pharmacy-website",
    title: "Pharmacy Website",
    summary: "Services, opening hours, refill requests and store info.",
    category: "website",
    domain: "healthcare",
    tags: ["healthcare", "pharmacy", "refill", "store"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a local pharmacy: a home page, a services page, a refill request form that asks only for a name, phone number and prescription reference, opening hours and location, delivery and pickup information, a health FAQ, a privacy notice page and a contact page. The website must not give medical advice, sell prescription medicines online or collect medical records.",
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
  {
    id: "restaurant-website",
    title: "Restaurant Website",
    summary: "Menu, opening hours, reservations and a contact page.",
    category: "website",
    domain: "services",
    tags: ["restaurant", "menu", "reservations", "local-business"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan the website for an independent restaurant: a home page with the story and a photo area, a full menu page with sections for starters, mains and desserts, prices and allergen notes, a reservations page with a booking form (date, time, party size, phone), opening hours and a location page with a map, a contact page, and a page for private events. Keep the tone warm and simple, with one clear call to book a table on every page.",
    icon: "home",
  },
  {
    id: "photography-portfolio",
    title: "Photography Portfolio Website",
    summary: "Galleries by category, booking requests and a short bio.",
    category: "website",
    domain: "services",
    tags: ["photography", "portfolio", "gallery", "bookings"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan the website for a freelance photographer: a home page with a featured gallery, gallery pages by category (weddings, portraits, events), a single project page with the story behind each shoot, a services and packages page with prices, a booking request form (name, email, date, shoot type, budget), an about page with a short bio, and a contact page. Images should be large, and the layout should let the photos lead.",
    icon: "heart",
  },
  {
    id: "salon-website",
    title: "Salon and Barber Website",
    summary: "Services with prices, staff, gallery and a booking request.",
    category: "website",
    domain: "services",
    tags: ["salon", "barber", "booking", "local-business"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan the website for a hair salon and barber shop: a home page with a short welcome and a clear book-now button, a services page with prices and durations, a staff page with each stylist and their specialties, a gallery of recent work, a booking request form (name, phone, service, preferred day and time), opening hours with a map, and a contact page. Keep it bright and simple, and make the booking button visible on every page.",
    icon: "scissors",
  },
  {
    id: "law-firm-website",
    title: "Law Firm Website",
    summary: "Practice areas, lawyer profiles, consultation requests and a clear disclaimer.",
    category: "website",
    domain: "services",
    tags: ["law", "legal", "consultation", "professional-services"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan the website for a small law firm: a home page that states the firm's focus and offers a free first consultation, practice area pages (each with a plain-language summary and when to call), lawyer profile pages with experience and qualifications, a page for past matters with placeholders for real details (never invented results or testimonials), a consultation request form (name, email, phone, area of law, short description), a FAQ page for common questions, and a contact page with the office address. Include a clear notice that the website is not legal advice.",
    icon: "briefcase",
  },
];
