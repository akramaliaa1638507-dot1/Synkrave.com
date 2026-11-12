import type { TemplateDefinition } from "../template-types";

/**
 * Website + app blueprint templates. Each prompt describes a product that has a public website and
 * a mobile app. The structure rules and the fixed stack (Next.js website, React Native with Expo
 * app, one shared Node.js Express backend) live in lib/kind-prompts, not here.
 * Ids are stored in generation_history.template_id, so they never change.
 */
export const WEBSITE_APP_TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: "restaurant-site-and-app",
    title: "Restaurant Website and Ordering App",
    summary: "A public site with the menu and a mobile app for orders.",
    category: "website_app",
    domain: "services",
    tags: ["restaurant", "ordering", "website", "mobile"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a restaurant with a public website and a mobile app that share one backend. The website has the menu, opening hours, location, photos and a table reservation form. The app lets regular customers sign in, order for pickup or delivery, pay, track the order and see past orders.",
    icon: "shopping-bag",
  },
  {
    id: "course-site-and-app",
    title: "Online Course Website and Learning App",
    summary: "A marketing site for courses and an app to learn on the go.",
    category: "website_app",
    domain: "education",
    tags: ["education", "courses", "website", "mobile"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan an online course business with a public website and a mobile app that share one backend. The website presents the courses, pricing, instructor profiles, reviews and a sign-up page. The app lets students sign in, watch lessons, track progress, take quizzes and get reminders.",
    icon: "book-open",
  },
  {
    id: "clinic-site-and-app",
    title: "Clinic Website and Patient App",
    summary: "Public information site plus an app for appointments.",
    category: "website_app",
    domain: "healthcare",
    tags: ["clinic", "appointments", "website", "mobile"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a medical clinic with a public website and a mobile app that share one backend. The website has services, doctors, locations, opening hours and a contact form. The app lets patients sign in, book and cancel appointments, see upcoming visits and receive reminders. It never stores medical records itself.",
    icon: "heart",
  },
  {
    id: "custom-website-app",
    title: "Custom Website + App Blueprint",
    summary: "Describe the website and the app you want to build.",
    category: "website_app",
    domain: "custom",
    tags: ["custom", "freeform", "website-app"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "layers",
  },
];
