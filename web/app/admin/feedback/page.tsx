import type { Metadata } from "next";
import { AdminFeedbackPage } from "@/components/admin/admin-pages";

export const metadata: Metadata = { title: "Admin: Feedback" };

export default function Page() {
  return <AdminFeedbackPage />;
}
