"use client";

import { AdminGate } from "@/components/admin/admin-gate";
import { AdminUsersScreen } from "@/components/admin/admin-users-screen";

/** The signed-in, admin-only frame around the users list. A function cannot be passed from a server page, so this wrapper is a client file. */
export function AdminUsersPage() {
  return <AdminGate>{(user) => <AdminUsersScreen userId={user.id} />}</AdminGate>;
}
