import type { Metadata } from "next";
import { PublicFooter, PublicNav } from "@/components/public-landing";
import { DesktopProduct } from "@/components/desktop-product";
import { getDesktopReleases } from "@/lib/desktop-releases";
import landing from "@/components/public-landing.module.css";

const title = "Download PyLake Desktop for Windows | PyLake";
const description = "Download PyLake Desktop, an offline-first data engineering workspace for SQL, local analytics, datasets, and lakehouse workflows on Windows.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://pylake.hellogaurav.me/desktop" },
  openGraph: { title, description, url: "https://pylake.hellogaurav.me/desktop", siteName: "PyLake", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default async function DesktopPage() {
  const feed = await getDesktopReleases();
  return <div className={landing.site}>
    <a className={landing.skip} href="#main">Skip to content</a>
    <PublicNav />
    <main id="main" tabIndex={-1}><DesktopProduct feed={feed} /></main>
    <PublicFooter />
  </div>;
}
