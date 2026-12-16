import EngineeringArenaWorkspace from "../../arena-workspace";

export default async function MissionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <EngineeringArenaWorkspace initialSlug={slug} />;
}
