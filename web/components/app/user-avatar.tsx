"use client";

import { Avatar } from "radix-ui";
import type { AuthUser } from "@/lib/api/types";
import { cn } from "@/lib/utils";

/** Two letters for the avatar when there is no photo: first and last word of the name, or the email name. */
export function initialsFor(user: Pick<AuthUser, "displayName" | "email">): string {
  const source = user.displayName?.trim() || user.email.split("@")[0] || "?";
  const words = source.split(/[\s._-]+/).filter(Boolean);
  const first = words[0] ?? source;
  const last = words[words.length - 1] ?? first;
  const letters = words.length >= 2 ? `${first.charAt(0)}${last.charAt(0)}` : source.slice(0, 2);
  return letters.toUpperCase();
}

interface UserAvatarProps {
  user: Pick<AuthUser, "displayName" | "email" | "avatarUrl">;
  className?: string;
}

/** The round avatar with the amber ring. Falls back to initials if there is no photo or it fails to load. */
export function UserAvatar({ user, className }: UserAvatarProps) {
  return (
    <Avatar.Root
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-warning bg-secondary align-middle select-none",
        className,
      )}
    >
      <Avatar.Image src={user.avatarUrl ?? undefined} alt="" className="size-full object-cover" />
      <Avatar.Fallback className="text-xs font-medium text-brand">{initialsFor(user)}</Avatar.Fallback>
    </Avatar.Root>
  );
}
