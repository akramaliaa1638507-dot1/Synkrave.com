"use client";

import { AuthGate } from "@/components/auth/auth-gate";
import { ProjectsScreen } from "@/components/projects/projects-screen";

/** The signed-in frame (header, menu) around the projects list. Signed-out visitors get the sign-in screen. */
export function ProjectsPage() {
  return <AuthGate layout="tabs" renderSignedIn={(user) => <ProjectsScreen userId={user.id} />} />;
}
