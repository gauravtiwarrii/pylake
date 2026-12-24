import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CoursePage } from "@/components/academy/course";
import { Discovery } from "@/components/academy/discovery";
import { Player } from "@/components/academy/player";
import { titleFromSlug } from "@/components/academy/types";

type Props = { params: Promise<{ segments?: string[] }> };

const titles: Record<string, string> = { paths: "Learning paths", courses: "Courses", dashboard: "My learning" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { segments = [] } = await params;
  const [area, slug] = segments;
  if (!area) return {};
  const name = slug && /^[a-z0-9-]+$/.test(slug) ? titleFromSlug(slug) : "";
  return { title: name || (titles[area] ?? "Academy") };
}

export default async function AcademyPage({ params }: Props) {
  const { segments = [] } = await params;
  const [area, slug, section, lesson] = segments;
  if (area === "courses" && slug && segments.length <= 4 && (!section || ["lessons", "lab", "assessment"].includes(section)) && (!lesson || section === "lessons"))
    return section ? <Player key={segments.join("/")} slug={slug} section={section} lessonSlug={lesson} /> : <CoursePage key={slug} slug={slug} />;
  if ((segments.length <= 1 && (!area || area in titles)) || (segments.length === 2 && area === "paths"))
    return <Discovery area={area ?? "home"} pathSlug={slug} />;
  notFound();
}
