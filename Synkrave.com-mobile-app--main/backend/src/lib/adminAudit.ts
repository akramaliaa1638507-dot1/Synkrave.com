import { adminAuditLog } from "../db";

/**
 * Every admin write goes through here. Pass the `tx` of the transaction that makes the
 * change, so the audit row commits or rolls back together with it.
 *
 * Add a new action name to AdminAction when an admin route needs one.
 */
export const ADMIN_ACTIONS = ["user.update", "credits.grant", "feedback.status"] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export interface AdminActionRecord {
  actor: { id: string; email: string };
  action: AdminAction;
  target?: { id: string; email: string };
  /** Only the fields that changed, as they were. */
  before?: Record<string, unknown>;
  /** Only the fields that changed, as they are now. */
  after?: Record<string, unknown>;
  reason?: string | undefined;
  ipAddress?: string | null | undefined;
}

// `tx` comes from db.transaction(...). The db export is loosely typed, so it is too.
export async function recordAdminAction(tx: any, record: AdminActionRecord): Promise<void> {
  await tx.insert(adminAuditLog).values({
    actorId: record.actor.id,
    actorEmail: record.actor.email,
    action: record.action,
    targetUserId: record.target?.id ?? null,
    targetEmail: record.target?.email ?? null,
    beforeState: record.before ?? null,
    afterState: record.after ?? null,
    reason: record.reason ?? null,
    ipAddress: record.ipAddress ? record.ipAddress.slice(0, 64) : null,
  });
}
