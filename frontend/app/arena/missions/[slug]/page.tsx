import type { Metadata } from "next";
import EngineeringArenaWorkspace from "../../arena-workspace";

export const metadata: Metadata = { title: "Mission" };

export default async function MissionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <EngineeringArenaWorkspace key={slug} slug={slug} />;
}
