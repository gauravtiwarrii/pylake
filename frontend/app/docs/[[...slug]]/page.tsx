import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiReference } from "@/components/academy/api-reference";
import { GuidePage, GuideList } from "@/components/academy/documentation";
import { guides } from "@/components/academy/guides";

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug = [] } = await params;
  const guide = guides.find((item) => item.slug === slug[0]);
  return guide ? { title: guide.title, description: guide.summary } : slug[0] === "api" ? { title: "API reference" } : {};
}

export default async function DocsPage({ params }: Props) {
  const { slug = [] } = await params;
  if (slug.length > 1) notFound();
  if (!slug[0]) return <GuideList />;
  if (slug[0] === "api") return <ApiReference />;
  const guide = guides.find((item) => item.slug === slug[0]);
  if (!guide) notFound();
  return <GuidePage slug={guide.slug} />;
}
