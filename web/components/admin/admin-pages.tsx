"use client";

import { AdminAuditScreen } from "@/components/admin/admin-audit-screen";
import { AdminFailuresScreen } from "@/components/admin/admin-failures-screen";
import { AdminFeedbackScreen } from "@/components/admin/admin-feedback-screen";
import { AdminGate } from "@/components/admin/admin-gate";

/**
 * The signed-in, admin-only frames for the three read screens. A function cannot be passed from a
 * server page, so these wrappers are client files.
 */
export function AdminFailuresPage() {
  return <AdminGate>{(user) => <AdminFailuresScreen userId={user.id} />}</AdminGate>;
}

export function AdminFeedbackPage() {
  return <AdminGate>{(user) => <AdminFeedbackScreen userId={user.id} />}</AdminGate>;
}

export function AdminAuditPage() {
  return <AdminGate>{(user) => <AdminAuditScreen userId={user.id} />}</AdminGate>;
}
