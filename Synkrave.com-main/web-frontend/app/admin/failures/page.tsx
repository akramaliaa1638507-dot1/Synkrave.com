import type { Metadata } from "next";
import { AdminFailuresPage } from "@/components/admin/admin-pages";

export const metadata: Metadata = { title: "Admin: Failures" };

export default function Page() {
  return <AdminFailuresPage />;
}
