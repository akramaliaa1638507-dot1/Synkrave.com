import type { Metadata } from "next";
import { AdminAuditPage } from "@/components/admin/admin-pages";

export const metadata: Metadata = { title: "Admin: Audit" };

export default function Page() {
  return <AdminAuditPage />;
}
