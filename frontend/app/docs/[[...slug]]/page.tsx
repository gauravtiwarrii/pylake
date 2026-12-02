import { notFound } from "next/navigation";
import { LearningFrame } from "@/components/academy/frame";
import { guides } from "@/components/academy/guides";
import { Documentation } from "@/components/academy/documentation";

export default async function DocsPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  if (
    slug.length > 1 ||
    (slug[0] && slug[0] !== "api" && !guides.some((g) => g.slug === slug[0]))
  )
    notFound();
  return (
    <LearningFrame>
      <Documentation slug={slug[0]} />
    </LearningFrame>
  );
}
