import type { Metadata } from "next";

export const metadata: Metadata = { title: "Create an account", description: "Create a PyLake account to upload data, build pipelines and take courses." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
