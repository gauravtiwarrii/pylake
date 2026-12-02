import { notFound } from "next/navigation";
import { LearningFrame } from "@/components/academy/frame";
import { Discovery } from "@/components/academy/discovery";
import { Player } from "@/components/academy/player";

export default async function AcademyPage({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const { segments = [] } = await params;
  const [area, slug, section, lesson] = segments;
  if (
    area === "courses" &&
    slug &&
    segments.length <= 4 &&
    (!section || ["lessons", "lab", "assessment"].includes(section)) &&
    (!lesson || section === "lessons")
  ) {
    return (
      <LearningFrame>
        <Player
          key={segments.join("/")}
          slug={slug}
          section={section}
          lessonSlug={lesson}
        />
      </LearningFrame>
    );
  }
  if (
    (segments.length <= 1 &&
      (!area || ["paths", "courses", "dashboard"].includes(area))) ||
    (segments.length === 2 &&
      area === "paths" &&
      slug === "data-engineering-foundations")
  ) {
    return (
      <LearningFrame>
        <Discovery area={area ?? "home"} />
      </LearningFrame>
    );
  }
  notFound();
}
