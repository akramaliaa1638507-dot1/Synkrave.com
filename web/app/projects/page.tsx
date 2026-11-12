import type { Metadata } from "next";
import { ProjectsPage } from "@/components/projects/projects-page";

export const metadata: Metadata = { title: "My projects" };

/** The address every link uses (/projects). /project (singular) still works too. */
export default function Page() {
  return <ProjectsPage />;
}
