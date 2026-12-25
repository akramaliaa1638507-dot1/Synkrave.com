import type { TemplateDefinition } from "../template-types";

/**
 * Website + app blueprint templates. Each prompt describes a product that has a web platform (public
 * pages and signed-in pages) and a mobile app. The structure rules and the fixed stack (Next.js website, React Native with Expo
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
      "Plan a restaurant with a public website and a mobile app that share one backend. The website has the menu, opening hours, location, photos and a table reservation form. The app lets regular customers sign in, order for pickup or delivery, pay, track the order and see past orders. Customers can also sign in on the website to order, pay and see past orders, and staff manage orders and reservations on a dashboard there.",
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
      "Plan an online course business with a public website and a mobile app that share one backend. The website presents the courses, pricing, instructor profiles, reviews and a sign-up page. The app lets students sign in, watch lessons, track progress, take quizzes and get reminders. Students can also sign in on the website to watch lessons and see progress, and instructors manage courses on a dashboard there.",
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
      "Plan a medical clinic with a public website and a mobile app that share one backend. The website has services, doctors, locations, opening hours and a contact form. The app lets patients sign in, book and cancel appointments, see upcoming visits and receive reminders. It never stores medical records itself. Patients can also sign in on the website to book and manage appointments, and staff manage the schedule on a dashboard there.",
    icon: "heart",
  },
  {
    id: "custom-website-app",
    title: "Custom Web + App Blueprint",
    summary: "Describe the website and the app you want to build.",
    category: "website_app",
    domain: "custom",
    tags: ["custom", "freeform", "website-app"],
    minTier: "free",
    promptMode: "freeform",
    prompt: "",
    icon: "layers",
  },
  {
    id: "gym-website-and-members-app",
    title: "Gym Website and Members App",
    summary: "A public gym site with a members app for classes and check-in.",
    category: "website_app",
    domain: "services",
    tags: ["gym", "fitness", "members", "booking"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a gym with a public website and a members app that share one backend. The website has a home page, membership plans with prices, a class timetable, a trainers page and a contact page with a trial-visit form. The members app has sign in, a class booking screen, a check-in screen that shows a membership code, a progress screen with weight and workout notes, and a profile screen. Staff can see the day's check-ins on a simple admin page in the website. Members can also sign in on the website to book classes and see their membership and progress.",
    icon: "heart",
  },
  {
    id: "tutoring-website-and-student-app",
    title: "Tutoring Website and Student App",
    summary: "A tutoring centre site with a student app for lessons and homework.",
    category: "website_app",
    domain: "education",
    tags: ["tutoring", "students", "lessons", "homework"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a tutoring centre with a public website and a student app that share one backend. The website has a home page, subjects and levels, tutor profiles, prices and packages, and a free-trial request form. The student app has sign in for students and parents, a timetable of lessons, a homework screen where tutors post tasks and students upload answers, a progress screen with scores by subject, and a message screen to contact the tutor. Tutors manage their lessons from a simple admin page on the website. Students and parents can also sign in on the website to see the timetable, homework and progress.",
    icon: "book-open",
  },
  {
    id: "hotel-website-and-booking-app",
    title: "Hotel Website and Booking App",
    summary: "A hotel website with rooms and a guest app for bookings and check-in.",
    category: "website_app",
    domain: "services",
    tags: ["hotel", "rooms", "booking", "guests"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a hotel with a public website and a guest app that share one backend. The website has a home page, rooms with photos and prices, amenities, a booking search by dates and guests, a location page, and a contact page. The guest app has sign in, a booking screen with dates and room type, a my stay screen with the check-in code and room details, a request screen for housekeeping or room service, and a receipts screen. Staff manage bookings from a simple admin page on the website. Guests can also sign in on the website to book, manage their stay and see receipts.",
    icon: "home",
  },
  {
    id: "salon-website-and-booking-app",
    title: "Salon Website and Booking App",
    summary: "A salon website with services, and a customer app to book and manage visits.",
    category: "website_app",
    domain: "services",
    tags: ["salon", "booking", "appointments", "customers"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a salon with a public website and a customer app that share one backend. The website has a home page, services with prices and durations, stylists, a gallery, and a contact page. The customer app has sign in, a booking screen that shows free time slots for a chosen stylist and service, an appointments screen to view, move or cancel visits up to two hours before, a loyalty card screen with visit count, and a profile screen. Staff see the day's bookings on a simple admin page on the website. Customers can also sign in on the website to book, move and cancel visits.",
    icon: "scissors",
  },
  {
    id: "real-estate-website-and-client-app",
    title: "Real Estate Website and Client App",
    summary: "Property listings on the web, and an app for clients to save homes and book viewings.",
    category: "website_app",
    domain: "services",
    tags: ["real-estate", "listings", "viewings", "clients"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a real estate agency with a public website and a client app that share one backend. The website has a home page, property listings with search by area, price and bedrooms, property pages with photos and a map, agent profiles, and a valuation request form. The client app has sign in, saved homes with alerts for new matches, a viewing booking screen with the agent's free times, a messages screen with the assigned agent, and a profile screen. Agents manage listings and viewings from an admin page. Clients can also sign in on the website to manage saved homes, viewings and messages.",
    icon: "home",
  },
];
