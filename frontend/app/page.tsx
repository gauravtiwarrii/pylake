import type { Metadata } from "next";
import Landing from "@/components/site/landing";

export const metadata: Metadata = {
  title: { absolute: "PyLake: from raw data to intelligence" },
  description: "Build pipelines, query datasets, manage your lakehouse and learn data engineering in one open-source workspace.",
  alternates: { canonical: "https://pylake.hellogaurav.me/" },
};

export default function HomePage() {
  return <Landing />;
}
