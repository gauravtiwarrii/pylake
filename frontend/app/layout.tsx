import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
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

const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const clerkEnabled = typeof clerkKey === "string" && clerkKey.startsWith("pk_");

function InnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <AppShell>{children}</AppShell>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // ClerkProvider is only mounted when a valid publishable key is configured
  // (key must start with "pk_"). When the env var is absent or empty —
  // including all current deployments without Clerk keys set — ClerkProvider
  // is bypassed entirely and the existing AuthProvider/useAuth() cookie flow
  // runs unchanged. This prevents the SSR throw that caused the production 500.
  if (clerkEnabled) {
    return (
      <ClerkProvider publishableKey={clerkKey!} dynamic>
        <InnerLayout>{children}</InnerLayout>
      </ClerkProvider>
    );
  }
  return <InnerLayout>{children}</InnerLayout>;
}
