/**
 * The signed-in user's profile photo URL, or null when there is none.
 *
 * Read defensively on purpose: a session saved on the device before profile photos existed has
 * no `avatarUrl` at all, and only https links are ever shown.
 */
export function avatarUrlOf(user: object): string | null {
  const value = (user as { avatarUrl?: unknown }).avatarUrl;
  return typeof value === "string" && value.startsWith("https://") ? value : null;
}
