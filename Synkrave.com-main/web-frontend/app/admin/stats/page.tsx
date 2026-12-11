import type { Metadata } from "next";
import { AdminStatsPage } from "@/components/admin/admin-stats-page";

export const metadata: Metadata = { title: "Admin: Stats" };

export default function Page() {
  return <AdminStatsPage />;
}
