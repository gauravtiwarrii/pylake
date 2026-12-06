import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import ArenaCompetitionsPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);

const competition = { slug: "winter-audit", title: "Winter audit", mission_slug: "arena-m012",
  mission_version: 1, opens_at: "2020-01-01T00:00:00Z", closes_at: "2099-01-01T00:00:00Z" };

beforeEach(() => { vi.mocked(api).mockReset(); });

it("shows an honest empty state when no competitions are scheduled", async () => {
  vi.mocked(api).mockResolvedValue({ data: { competitions: [] } });
  render(<ArenaCompetitionsPage />);
  expect(await screen.findByText("No competitions scheduled")).toBeInTheDocument();
  expect(screen.queryByText(/verified of/)).not.toBeInTheDocument();
});

it("shows only server verified rankings and enrolls the current account", async () => {
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/enrollment") && options?.method === "POST") return { data: { alias: "engineer-me", enrolled_at: competition.opens_at } };
    if (path.endsWith("/me")) return { error: "Not enrolled", status: 404 };
    if (path.includes("/leaderboard")) return { data: { enrolled_count: 3, verified_count: 1,
      rankings: [{ rank: 1, alias: "engineer-verified", verified_at: "2020-01-02T00:00:00Z" }] } };
    return { data: { competitions: [competition] } };
  });
  render(<ArenaCompetitionsPage />);
  expect(await screen.findByText("1 verified of 3 enrolled")).toBeInTheDocument();
  expect(screen.getByText(/engineer-verified/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
  expect(await screen.findByText("engineer-me")).toBeInTheDocument();
  await waitFor(() => expect(vi.mocked(api).mock.calls.some(([path, options]) =>
    path.endsWith("/enrollment") && options?.method === "POST")).toBe(true));
});
