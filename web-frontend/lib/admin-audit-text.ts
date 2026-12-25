 function formatValue(value: unknown): string {
  if (value === undefined || value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/**
 * One readable line for an admin action, from its before and after snapshots. Used by the user
 * screen. The audit screen has its own copy of this; the two can be merged later.
 */
export function describeAuditChange(
  action: string,
  beforeState: Record<string, unknown> | null,
  afterState: Record<string, unknown> | null,
): string {
  const before = beforeState ?? {};
  const after = afterState ?? {};

  if (action === "credits.grant") {
    return `+${formatValue(after["granted"])} credits (balance ${formatValue(before["creditBalance"])} → ${formatValue(after["creditBalance"])})`;
  }

  const parts: string[] = [];
  for (const key of Object.keys(after)) {
    if (key === "feedbackId") continue;
    parts.push(`${key}: ${formatValue(before[key])} → ${formatValue(after[key])}`);
  }
  return parts.join(", ");
}
