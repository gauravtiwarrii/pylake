import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DataExplorerPage from "@/app/workspaces/[workspaceId]/data/page";
import PipelinesPage from "@/app/workspaces/[workspaceId]/pipelines/page";
import { api, downloadFile } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: vi.fn(), API_URL: "", downloadFile: vi.fn().mockResolvedValue(undefined) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/ai-page-context", () => ({ useAIPageContext: () => {} }));
vi.mock("@/components/auth-provider", () => {
  const user = { id: "viewer" };
  return { useAuth: () => ({ user }) };
});

const params = Promise.resolve({ workspaceId: "workspace-a" });
const base = "/api/v1/workspaces/workspace-a";
const scroll = vi.fn();

describe("command palette destinations", () => {
  const originalScroll = Element.prototype.scrollIntoView;
  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = scroll;
  });
  afterEach(() => {
    cleanup();
    Element.prototype.scrollIntoView = originalScroll;
    vi.mocked(api).mockReset();
  });

  it("opens and scrolls to a linked dataset outside the current list page", async () => {
    const dataset = {
      id: "older-dataset", name: "Historical sales", original_filename: "historical-sales.csv",
      file_format: "csv", file_size_bytes: 80, ingestion_status: "COMPLETED",
      created_at: "2026-01-01", updated_at: "2026-01-02",
    };
    vi.mocked(api).mockImplementation(async (path) => {
      if (path.startsWith(base + "/datasets?")) return { data: { items: [], total: 32 } };
      if (path === base + "/datasets/older-dataset") return { data: dataset };
      if (path === base + "/members") return { data: [] };
      return { data: { items: [] } };
    });

    const searchParams = Promise.resolve({ dataset_id: dataset.id });
    await act(async () => { render(<DataExplorerPage params={params} searchParams={searchParams} />); });
    expect(await screen.findByText("historical-sales.csv")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Download original" }));
    expect(downloadFile).toHaveBeenCalledWith(base + "/datasets/older-dataset/download", "historical-sales.csv");
    expect(scroll.mock.contexts).toContain(screen.getByRole("complementary"));
  });

  it("selects the new pipeline on same-page navigation and ignores late results for the old link", async () => {
    const first = { id: "first", name: "First pipeline", status: "DRAFT" };
    const second = { id: "second", name: "Second pipeline", status: "ACTIVE" };
    let resolveFirst!: (value: { data: { pipeline: typeof first; steps: [] } }) => void;
    const pending = new Promise<{ data: { pipeline: typeof first; steps: [] } }>((resolve) => { resolveFirst = resolve; });
    vi.mocked(api).mockImplementation(async (path) => {
      if (path === base + "/pipelines") return { data: [first, second] };
      if (path === base + "/pipelines/first") return pending;
      if (path === base + "/pipelines/second") return { data: { pipeline: second, steps: [] } };
      if (path.endsWith("/runs")) return { data: [] };
      return {};
    });

    const firstQuery = Promise.resolve({ pipeline: first.id });
    const secondQuery = Promise.resolve({ pipeline: second.id });
    const view = await act(async () => render(<PipelinesPage params={params} searchParams={firstQuery} />));
    expect(vi.mocked(api)).toHaveBeenCalledWith(base + "/pipelines/first", expect.anything());
    await act(async () => { view.rerender(<PipelinesPage params={params} searchParams={secondQuery} />); });
    const heading = await screen.findByRole("heading", { name: "Second pipeline" });
    expect(scroll.mock.contexts).toContain(heading.closest("section"));
    await act(async () => { resolveFirst({ data: { pipeline: first, steps: [] } }); });
    expect(heading).toBeVisible();
    expect(screen.getByRole("button", { name: /Second pipeline/ })).toHaveAttribute("aria-pressed", "true");
  });
});
