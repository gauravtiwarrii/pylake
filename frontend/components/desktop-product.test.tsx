import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DesktopProduct, detectPlatform } from "./desktop-product";
import type { DesktopInstaller } from "@/lib/desktop-releases";

const installer = (type: "exe" | "msi", sha: string): DesktopInstaller => ({
  version: "0.1.0-alpha.1", platform: "windows", architecture: "x64", installer_type: type, download_url: `https://example.test/setup.${type}`, file_size: 2 * 1024 * 1024,
  sha256: sha, published_at: "2026-12-20T00:00:00Z", release_channel: "development-preview", signature_status: "unverified", release_notes: "First preview", release_url: "https://example.test/release",
});

describe("DesktopProduct", () => {
  it("offers no download while nothing is published", () => {
    render(<DesktopProduct feed={{ installers: [], source_status: "available" }} />);
    expect(screen.getByRole("heading", { name: "No public installer yet" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Download/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See release status" })).toHaveAttribute("href", "#download");
  });

  it("recommends the x64 EXE and lets the reader choose the MSI", () => {
    render(<DesktopProduct feed={{ installers: [installer("msi", "B".repeat(64)), installer("exe", "A".repeat(64))], source_status: "available" }} />);
    expect(screen.getByRole("link", { name: "Download EXE" })).toHaveAttribute("href", "https://example.test/setup.exe");
    expect(screen.getByText("A".repeat(64))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /MSI/ }));
    expect(screen.getByRole("link", { name: "Download MSI" })).toHaveAttribute("href", "https://example.test/setup.msi");
    expect(screen.getByText("B".repeat(64))).toBeInTheDocument();
    expect(screen.getByText("Not verified")).toBeInTheDocument();
  });

  it("recognises the visitor's system", () => {
    expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe("mac");
  });
});
