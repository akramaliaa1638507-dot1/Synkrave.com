"use client";

import { AdminGate } from "@/components/admin/admin-gate";
import { AdminStatsScreen } from "@/components/admin/admin-stats-screen";

/** The signed-in, admin-only frame around the stats screen. */
export function AdminStatsPage() {
  return <AdminGate>{(user) => <AdminStatsScreen userId={user.id} />}</AdminGate>;
}
