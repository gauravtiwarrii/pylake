import type { Metadata } from "next";
import { RecordFrame } from "@/components/academy/frame";

export const metadata: Metadata = { title: "Certificate verification", robots: { index: false } };

export default function VerifyLayout({ children }: { children: React.ReactNode }) {
  return <RecordFrame>{children}</RecordFrame>;
}
