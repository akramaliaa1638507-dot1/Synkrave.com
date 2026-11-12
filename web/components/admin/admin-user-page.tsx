"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/admin-gate";
import { AdminUserScreen } from "@/components/admin/admin-user-screen";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opened as /admin/user?id=<uuid>, the same address the Expo app uses. */
function UserFromAddress() {
  const id = useSearchParams().get("id");
  return (
    <AdminGate>
      {(user) =>
        id !== null && UUID.test(id) ? (
          <AdminUserScreen userId={user.id} targetId={id} />
        ) : (
          <p className="py-16 text-center text-sm">That link does not point to a user. Open one from the users list.</p>
        )
      }
    </AdminGate>
  );
}

export function AdminUserPage() {
  return (
    <Suspense fallback={null}>
      <UserFromAddress />
    </Suspense>
  );
}
