export type DesktopInstaller = {
  version: string;
  platform: "windows";
  architecture: "x64" | "arm64";
  installer_type: "exe" | "msi";
  download_url: string;
  file_size: number;
  sha256: string;
  published_at: string;
  release_channel: "stable" | "beta" | "development-preview";
  signature_status: "unverified";
  release_notes: string;
  release_url: string;
};

export type DesktopReleaseFeed = {
  installers: DesktopInstaller[];
  source_status: "available" | "unavailable";
};

type GithubAsset = { name?: unknown; size?: unknown; browser_download_url?: unknown; digest?: unknown };
type GithubRelease = { tag_name?: unknown; draft?: unknown; prerelease?: unknown; published_at?: unknown; body?: unknown; html_url?: unknown; assets?: unknown };

const artifactPrefix = "https://github.com/gauravtiwarrii/pylake/releases/download/";
const releaseUrlPrefix = "https://github.com/gauravtiwarrii/pylake/releases/tag/";

export function parseDesktopReleases(input: unknown): DesktopInstaller[] {
  if (!Array.isArray(input)) return [];
  const installers: DesktopInstaller[] = [];
  for (const entry of input as GithubRelease[]) {
    if (!entry || entry.draft || typeof entry.tag_name !== "string" || !/^desktop-v\d+\.\d+\.\d+(?:[-.][\w.-]+)?$/i.test(entry.tag_name)) continue;
    if (typeof entry.published_at !== "string" || !Number.isFinite(Date.parse(entry.published_at))) continue;
    if (typeof entry.html_url !== "string" || !entry.html_url.startsWith(releaseUrlPrefix)) continue;
    if (!Array.isArray(entry.assets)) continue;
    const version = entry.tag_name.slice("desktop-v".length);
    const channel = !entry.prerelease ? "stable" : /beta/i.test(version) ? "beta" : "development-preview";
    for (const asset of entry.assets as GithubAsset[]) {
      if (!asset || typeof asset.name !== "string" || typeof asset.browser_download_url !== "string") continue;
      const match = /^PyLake[ .]Desktop_.*_(x64|arm64)(?:_en-US)?(?:-setup)?\.(exe|msi)$/i.exec(asset.name);
      const namedSetup = asset.name === "PyLake-Desktop-Setup.exe";
      if ((!match && !namedSetup) || !asset.browser_download_url.startsWith(artifactPrefix + entry.tag_name + "/")) continue;
      if (typeof asset.size !== "number" || !Number.isSafeInteger(asset.size) || asset.size <= 0) continue;
      if (typeof asset.digest !== "string" || !/^sha256:[a-f\d]{64}$/i.test(asset.digest)) continue;
      installers.push({
        version,
        platform: "windows",
        architecture: (namedSetup ? "x64" : match![1].toLowerCase()) as "x64" | "arm64",
        installer_type: (namedSetup ? "exe" : match![2].toLowerCase()) as "exe" | "msi",
        download_url: asset.browser_download_url,
        file_size: asset.size,
        sha256: asset.digest.slice(7).toUpperCase(),
        published_at: entry.published_at,
        release_channel: channel,
        signature_status: "unverified",
        release_notes: typeof entry.body === "string" ? entry.body.slice(0, 5000) : "",
        release_url: entry.html_url,
      });
    }
  }
  return installers.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
}

export async function getDesktopReleases(): Promise<DesktopReleaseFeed> {
  try {
    const response = await fetch("https://api.github.com/repos/gauravtiwarrii/pylake/releases?per_page=30", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "pylake-desktop-release-center" },
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { installers: [], source_status: "unavailable" };
    return { installers: parseDesktopReleases(await response.json()), source_status: "available" };
  } catch {
    return { installers: [], source_status: "unavailable" };
  }
}
