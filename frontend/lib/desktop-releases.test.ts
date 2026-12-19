import { describe, expect, it } from "vitest";
import { parseDesktopReleases } from "./desktop-releases";

const valid = {
  tag_name: "desktop-v0.1.0-beta.1",
  draft: false,
  prerelease: true,
  published_at: "2026-12-19T10:00:00Z",
  body: "Preview notes",
  html_url: "https://github.com/gauravtiwarrii/pylake/releases/tag/desktop-v0.1.0-beta.1",
  assets: [{
    name: "PyLake Desktop_0.1.0_x64-setup.exe",
    size: 164_000_000,
    digest: `sha256:${"a".repeat(64)}`,
    browser_download_url: "https://github.com/gauravtiwarrii/pylake/releases/download/desktop-v0.1.0-beta.1/PyLake%20Desktop_0.1.0_x64-setup.exe",
  }],
};

describe("desktop release manifest", () => {
  it("activates a public artifact with a real digest and approved release URL", () => {
    expect(parseDesktopReleases([valid])).toEqual([expect.objectContaining({
      version: "0.1.0-beta.1", architecture: "x64", installer_type: "exe",
      release_channel: "beta", signature_status: "unverified", sha256: "A".repeat(64),
    })]);
  });

  it("recognizes the named Windows x64 setup artifact", () => {
    const asset = { ...valid.assets[0], name: "PyLake-Desktop-Setup.exe", browser_download_url: "https://github.com/gauravtiwarrii/pylake/releases/download/desktop-v0.1.0-beta.1/PyLake-Desktop-Setup.exe" };
    expect(parseDesktopReleases([{ ...valid, assets: [asset] }])).toEqual([
      expect.objectContaining({ architecture: "x64", installer_type: "exe", download_url: asset.browser_download_url }),
    ]);
  });

  it("recognizes the MSI asset name normalized by GitHub", () => {
    const asset = { ...valid.assets[0], name: "PyLake.Desktop_0.1.0_x64_en-US.msi", browser_download_url: "https://github.com/gauravtiwarrii/pylake/releases/download/desktop-v0.1.0-beta.1/PyLake.Desktop_0.1.0_x64_en-US.msi" };
    expect(parseDesktopReleases([{ ...valid, assets: [asset] }])).toEqual([
      expect.objectContaining({ architecture: "x64", installer_type: "msi", download_url: asset.browser_download_url }),
    ]);
  });

  it("does not offer drafts, CI artifacts, missing checksums, or arbitrary URLs as downloads", () => {
    const altered = (patch: Record<string, unknown>) => ({ ...valid, ...patch });
    expect(parseDesktopReleases([
      altered({ draft: true }),
      altered({ assets: [{ ...valid.assets[0], digest: null }] }),
      altered({ assets: [{ ...valid.assets[0], browser_download_url: "https://example.com/installer.exe" }] }),
      altered({ tag_name: "v0.1.0" }),
    ])).toEqual([]);
  });
});
