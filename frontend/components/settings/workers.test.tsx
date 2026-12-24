import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { Workers } from "./workers";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
const worker = (status: string) => ({ worker_id: `worker-${status}`, last_seen_at: new Date().toISOString(), status, active_job_id: null });

describe("Workers", () => {
  beforeEach(() => { vi.mocked(api).mockReset(); });

  it("explains a sleeping worker instead of calling it missing", async () => {
    vi.mocked(api).mockResolvedValue({ data: { workers: [worker("SLEEPING")] } });
    render(<Workers workspaceId="w1" />);
    expect(await screen.findByText("Sleeping")).toBeInTheDocument();
    expect(screen.getByText(/up to 15 minutes to start/)).toBeInTheDocument();
    expect(screen.queryByText("No worker is connected.")).not.toBeInTheDocument();
  });

  it("does not warn about delays while another worker is awake", async () => {
    vi.mocked(api).mockResolvedValue({ data: { workers: [worker("ONLINE"), worker("SLEEPING")] } });
    render(<Workers workspaceId="w1" />);
    expect(await screen.findByText("Online")).toBeInTheDocument();
    expect(screen.queryByText(/up to 15 minutes to start/)).not.toBeInTheDocument();
  });
});
