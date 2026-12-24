import type { Metadata } from "next";
import { AcademyFrame } from "@/components/academy/frame";

export const metadata: Metadata = {
  title: "Academy",
  description: "Learn data engineering by moving one retail delivery from a raw file to a verified table, with SQL and pipelines you run yourself.",
};

export default function AcademyLayout({ children }: { children: React.ReactNode }) {
  return <AcademyFrame>{children}</AcademyFrame>;
}
