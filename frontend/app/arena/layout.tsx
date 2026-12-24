import type { Metadata } from "next";
import { ArenaFrame } from "./arena-frame";

export const metadata: Metadata = {
  title: "Engineering Arena",
  description: "Practice data engineering on realistic missions, checked against protected test cases.",
};

export default function ArenaLayout({ children }: { children: React.ReactNode }) {
  return <ArenaFrame>{children}</ArenaFrame>;
}
