"use client";

import { AuthGate } from "@/components/auth/auth-gate";
import { ProjectScreen } from "@/components/project/project-screen";

/** The signed-in frame (header, menu) around one project. Signed-out visitors get the sign-in screen. */
export function ProjectPage({ projectId }: { projectId: string }) {
  return <AuthGate renderSignedIn={(user) => <ProjectScreen userId={user.id} projectId={projectId} />} />;
}
