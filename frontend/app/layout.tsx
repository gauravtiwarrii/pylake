import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { AppShell } from "@/components/app-shell";
import { ClerkProvider } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: {
    default: "PyLake — Build. Analyze. Innovate.",
    template: "%s | PyLake",
  },
  description:
    "PyLake brings data engineering, lakehouse analytics, SQL, pipelines and optional AI assistance into one open-source platform.",
  applicationName: "PyLake",
  openGraph: {
    title: "PyLake — Build. Analyze. Innovate.",
    description:
      "An AI-powered lakehouse platform for data engineering, analytics and orchestration.",
    siteName: "PyLake",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "PyLake — Build. Analyze. Innovate.",
    description: "AI-Powered Lakehouse Platform.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider dynamic signInUrl="/login" signUpUrl="/register"
      signInFallbackRedirectUrl="/workspaces" signUpFallbackRedirectUrl="/workspaces">
      <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
        <body>
          <ThemeProvider>
            <AppShell>{children}</AppShell>
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
