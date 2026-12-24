import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider, themeScript } from "@/components/theme-provider";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/toast";
import { ClerkProvider } from "@clerk/nextjs";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL("https://pylake.hellogaurav.me"),
  title: {
    default: "PyLake · From raw data to intelligence",
    template: "%s | PyLake",
  },
  description:
    "PyLake brings data engineering, lakehouse analytics, SQL, pipelines and optional AI assistance into one open-source platform.",
  applicationName: "PyLake",
  openGraph: {
    title: "PyLake · From raw data to intelligence",
    description:
      "Build pipelines, query datasets, manage your lakehouse and learn data engineering in one open-source workspace.",
    siteName: "PyLake",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "PyLake · From raw data to intelligence",
    description: "An open-source workspace for data engineering, lakehouse analytics and learning.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#070a10" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider dynamic signInUrl="/login" signUpUrl="/register"
      signInFallbackRedirectUrl="/workspaces" signUpFallbackRedirectUrl="/workspaces">
      <html lang="en" data-scroll-behavior="smooth" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
        <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
        <body>
          <ThemeProvider>
            <AppShell>{children}</AppShell>
            <Toaster />
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
