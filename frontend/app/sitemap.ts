import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://pylake.hellogaurav.me";
  return ["/", "/desktop", "/docs", "/academy"].map((path) => ({
    url: base + path,
    changeFrequency: path === "/desktop" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : path === "/desktop" ? 0.9 : 0.6,
  }));
}
