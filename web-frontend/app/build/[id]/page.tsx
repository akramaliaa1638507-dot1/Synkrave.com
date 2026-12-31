import type { Metadata } from "next";
import { BuildPage } from "@/components/build/build-page";

export const metadata: Metadata = { title: "Build" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BuildPage jobId={id} />;
}
