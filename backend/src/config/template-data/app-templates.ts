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
  {
    id: "fitness-class-booking-app",
    title: "Fitness Class Booking App",
    summary: "Browse classes, book a spot, and get reminders.",
    category: "app",
    domain: "healthcare",
    tags: ["fitness", "booking", "classes", "reminders"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for members of a fitness studio. Screens: sign in, a class timetable by day with instructor and level, a class detail screen with spots left, booking and a waiting list when the class is full, a bookings screen to view and cancel upcoming classes (cancel allowed up to 2 hours before), a profile screen with membership status, and a notifications screen for reminders the day before a class. Admins can add classes and see who is booked. Keep the design calm and simple.",
    icon: "heart",
  },
  {
    id: "expense-tracker-app",
    title: "Expense Tracker App",
    summary: "Log spending, set monthly budgets and see where money goes.",
    category: "app",
    domain: "finance",
    tags: ["expenses", "budget", "personal-finance", "charts"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for personal expense tracking. Screens: sign in, a home screen with this month's total and the budget left, an add-expense screen (amount, category, date, note, optional receipt photo), a categories screen with monthly budgets and warnings near the limit, a monthly report screen with a chart by category and a comparison with last month, and a settings screen for currency and reminders. All data is stored per user and never shared.",
    icon: "dollar-sign",
  },
  {
    id: "study-planner-app",
    title: "Study Planner App",
    summary: "Plan study sessions, track assignments and get reminders before deadlines.",
    category: "app",
    domain: "education",
    tags: ["study", "planner", "students", "reminders"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for university students to organise their study. Screens: sign in, a weekly planner that places study sessions around classes, an assignments screen with due dates, a progress bar for each course, a focus timer that logs completed sessions, reminders one day and one hour before a deadline, and a settings screen for the week start day and notification times. Each student sees only their own data. Keep the design calm and free of clutter.",
    icon: "book-open",
  },
  {
    id: "habit-tracker-app",
    title: "Habit Tracker App",
    summary: "Daily habits with streaks, reminders and a simple weekly view.",
    category: "app",
    domain: "custom",
    tags: ["habits", "streaks", "reminders", "wellbeing"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for tracking daily habits. Screens: sign in, a today screen listing the habits to do with a tick button for each, a habit detail screen with the streak and history, an add-habit screen (name, frequency, reminder time, colour), a weekly summary screen with completion percentages, and a settings screen for reminders and data export. Missing a day resets only that habit's streak, and the app encourages without shaming the user.",
    icon: "check-square",
  },
  {
    id: "event-ticketing-app",
    title: "Event Ticketing App",
    summary: "Browse events, buy tickets and show a ticket at the door.",
    category: "app",
    domain: "services",
    tags: ["events", "tickets", "payments", "check-in"],
    minTier: "free",
    promptMode: "fixed",
    prompt:
      "Plan a mobile app for an events company. Screens: sign in, a list of upcoming events with date, place and price, an event detail screen with a ticket choice (type and quantity), a checkout screen that uses the payment provider, a my tickets screen where each ticket shows a QR code, and a check-in screen for staff to scan tickets and see if they are valid or already used. Organisers see sales per event. Ticket codes must never be reused.",
    icon: "ticket",
  },
];
