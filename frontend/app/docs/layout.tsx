import type { Metadata } from "next";
import { DocsFrame } from "@/components/academy/frame";

export const metadata: Metadata = {
  title: "Documentation",
  description: "PyLake guides for ingesting data, running pipelines and earning certificates, with a reference for every API operation.",
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <DocsFrame>{children}</DocsFrame>;
}
