import type { Metadata } from "next";
import { AdminUserPage } from "@/components/admin/admin-user-page";

export const metadata: Metadata = { title: "Admin: User" };

export default function Page() {
  return <AdminUserPage />;
}
