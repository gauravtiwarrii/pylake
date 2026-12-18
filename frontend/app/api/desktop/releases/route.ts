import { getDesktopReleases } from "@/lib/desktop-releases";

export async function GET() {
  return Response.json(await getDesktopReleases(), {
    headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" },
  });
}
