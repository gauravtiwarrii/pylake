import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import ArenaCareerPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);
beforeEach(() => { vi.mocked(api).mockReset(); });

it("shows the evidence counts and explicit practice scope", async () => {
  vi.mocked(api).mockResolvedValue({ data: { basis: "Passing versioned submissions", scope: "Internal practice only",
    verified_mission_count: 2, available_mission_count: 69,
    skill_coverage: [{ category: "Data quality", verified_missions: 2, available_missions: 8 }],
    pathways: [{ id: "foundation", title: "Foundation practice", role_focus: "Junior Engineer practice",
      ready_for_practice: false, requirements: [{ id: "easy_missions", actual: 2, required: 3, remaining: 1, met: false }] }],
    next_mission: { slug: "arena-e003", title: "Order reconciliation", category: "Data quality" } } });
  render(<ArenaCareerPage />);
  expect(await screen.findByText("2 verified missions")).toBeInTheDocument();
  expect(screen.getByText("Internal practice only")).toBeInTheDocument();
  expect(screen.getByText("1 to go")).toBeInTheDocument();
  expect(screen.getByText("Order reconciliation")).toBeInTheDocument();
});

it("does not invent progress when the API fails", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Unavailable", status: 503 });
  render(<ArenaCareerPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.queryByText(/verified missions/)).not.toBeInTheDocument();
});
