import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import PublicPassportPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ token: "a".repeat(64) }) }));
afterEach(cleanup);
beforeEach(() => { vi.mocked(api).mockReset(); });

it("renders only shared verified evidence", async () => {
  vi.mocked(api).mockResolvedValue({ data: { display_name: "Ada", basis: "Passing versioned submissions",
    scope: "Internal practice only", verified_mission_count: 1, expires_at: "2027-01-01T00:00:00Z",
    skill_coverage: [{ category: "Data quality", verified_missions: 1, available_missions: 8 }],
    evidence: [{ mission_slug: "audit", title: "Payment audit", mission_version: 1,
      skill_category: "Data quality", score: 100, assisted: false }] } });
  render(<PublicPassportPage />);
  expect(await screen.findByRole("heading", { name: "Ada" })).toBeInTheDocument();
  expect(screen.getByText("Payment audit")).toBeInTheDocument();
  expect(screen.getByText("Internal practice only")).toBeInTheDocument();
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/arena/passport/public/" + "a".repeat(64));
});

it("shows an unavailable link without invented achievements", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Passport link not found.", status: 404 });
  render(<PublicPassportPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Passport link not found.");
  expect(screen.queryByText(/verified mission/)).not.toBeInTheDocument();
});
