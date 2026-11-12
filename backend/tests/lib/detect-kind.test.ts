import { describe, expect, it } from "vitest";
import { detectKind } from "../../src/lib/detect-kind";

/** Pure function: no database, no network. */
describe("detectKind", () => {
  it.each([
    ["A booking site for my salon with online payments", "website"],
    ["Landing page for a neighbourhood bakery", "website"],
    ["A website for a real estate agent in Lahore", "website"],
    ["web app for tracking invoices and payments", "website"],
    ["A mobile friendly website for a dentist", "website"],
    ["Booking app for a barber shop", "app"],
    ["Gym with a public site and a members app", "website_app"],
    ["Send new form leads to a CRM and Slack", "automation"],
    ["Automate invoice reminders with zapier", "automation"],
    ["Support agent for an online clothing store", "agent"],
    ["Receptionist that books dental appointments", "agent"],
    ["AI agent that answers customers on my website", "agent"],
  ])("%s -> %s", (prompt, expected) => {
    expect(detectKind(prompt)).toBe(expected);
  });

  it("understands Urdu words for app and website", () => {
    expect(detectKind("میرے سیلون کے لیے ایک ایپ بنائیں")).toBe("app");
    expect(detectKind("ایک ویب سائٹ اور ایپ چاہیے کلینک کے لیے")).toBe("website_app");
  });

  it.each([
    "Something for my clinic to manage patients",
    "Website with a chatbot for my shop",
    "Habit tracker with daily reminders",
    "hi",
    "",
  ])("is not sure about %j", (prompt) => {
    expect(detectKind(prompt)).toBeNull();
  });
});
