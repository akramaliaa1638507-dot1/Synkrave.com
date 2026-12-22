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
  {
    id: "client-portal-website",
    title: "Client Portal Website",
    summary: "A client sign-in area for files, invoices and project updates.",
    category: "web_platform",
    domain: "services",
    tags: ["client-portal", "files", "invoices", "projects"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a website for a small consultancy with a public part and a client portal behind sign-in. The public part has a home page, services, case studies, a team page and a contact form. The portal has sign-in and password reset, a project list with status and next steps, a files area where clients download and upload documents, an invoices page with payment status, and a messages page for each project. Staff manage clients, projects and files from an admin area. Each client sees only their own data.",
    icon: "users",
  },
  {
    id: "staff-scheduling-web-platform",
    title: "Staff Scheduling Web Platform",
    summary: "A sign-in web tool for managers to plan shifts and staff to view them.",
    category: "web_platform",
    domain: "hr",
    tags: ["scheduling", "shifts", "staff", "hr"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a web platform for a small team that works in shifts. Staff sign in and see their own weekly schedule, can request swaps and time off, and get a notice when a request is answered. Managers have a weekly grid to create shifts, assign staff by role, see conflicts and hours per person, approve or decline requests, and export the week as a table. Each staff member sees only their own details. Keep the interface plain, fast, and easy to use on a phone browser.",
    icon: "calendar",
  },
  {
    id: "job-board-website",
    title: "Job Board Website",
    summary: "Job listings for employers and job seekers, with applications.",
    category: "web_platform",
    domain: "hr",
    tags: ["jobs", "recruitment", "applications", "employers"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a job board website with two sides behind sign-in. Public pages: a home page with a job search by title, location and type, job detail pages, and a company profile page. Job seekers sign up, build a profile with their CV, apply to a job with a short note, and track each application's status. Employers post jobs with a clear form, see applicants, move them through stages (new, shortlisted, interview, offer, rejected), and message them. Each user sees only their own data.",
    icon: "briefcase",
  },
  {
    id: "event-registration-platform",
    title: "Event Registration Platform",
    summary: "Event pages, registration forms and attendee lists for organisers.",
    category: "web_platform",
    domain: "services",
    tags: ["events", "registration", "attendees", "organisers"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a web platform for organisers of conferences and workshops. Public pages: a list of events, and an event page with the agenda, speakers, venue and a register button. Attendees sign up, register for an event with a form (name, organisation, dietary needs), and receive a confirmation with a ticket code. Organisers sign in to create events, set capacity and a registration deadline, see the attendee list, check people in on the day, and export the list as a table. Registration closes automatically when capacity is reached.",
    icon: "calendar",
  },
  {
    id: "community-forum-website",
    title: "Community Forum Website",
    summary: "A members' forum with topics, replies and moderation.",
    category: "web_platform",
    domain: "custom",
    tags: ["forum", "community", "moderation", "members"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a community forum website with public and member areas. Public: a home page listing popular topics, and read-only access to threads. Members sign up, post new topics in categories, reply, like useful replies, and report posts that break the rules. Moderators see the report queue, can hide or restore a post, warn a member, and lock a thread. Each member can edit or delete their own posts. Keep the layout clear and easy to read on a phone.",
    icon: "message-circle",
  },
];
