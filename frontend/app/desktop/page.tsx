import type { Metadata } from "next";
import { SiteFooter } from "@/components/site/footer";
import { SiteNav } from "@/components/site/nav";
import { DesktopProduct } from "@/components/desktop-product";
import { getDesktopReleases } from "@/lib/desktop-releases";
import site from "@/components/site/site.module.css";

const title = "PyLake Desktop for Windows | PyLake";
const description = "Open CSV and Parquet files on your Windows PC and query them with DuckDB SQL, offline. PyLake Desktop is a development preview.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://pylake.hellogaurav.me/desktop" },
  openGraph: { title, description, url: "https://pylake.hellogaurav.me/desktop", siteName: "PyLake", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default async function DesktopPage() {
  const feed = await getDesktopReleases();
  return <div className={site.site}>
    <a className="app-skip" href="#main">Skip to content</a>
    <SiteNav />
    <main id="main" tabIndex={-1}><DesktopProduct feed={feed} /></main>
    <SiteFooter />
  </div>;
}
