import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import EngineeringPassportPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);
beforeEach(() => { vi.mocked(api).mockReset(); });

const passport = { display_name: "Private Name", basis: "Passing versioned submissions", scope: "Internal practice only",
  verified_mission_count: 1, skill_coverage: [{ category: "Data quality", verified_missions: 1, available_missions: 8 }],
  pathways: [{ id: "foundation", title: "Foundation", ready_for_practice: false }],
  evidence: [{ mission_slug: "audit", mission_version: 1, title: "Payment audit", skill_category: "Data quality", score: 100,
    assisted: false, verified_at: "2026-12-06T00:00:00Z" }] };
const share = { id: "share-1", display_name: "Ada", created_at: "2026-12-06T00:00:00Z",
  expires_at: "2027-01-05T00:00:00Z", revoked_at: null, active: true };

it("requires explicit consent before creating a time-limited link", async () => {
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path === "/api/v1/arena/passport") return { data: passport };
    if (path === "/api/v1/arena/passport/shares" && options?.method === "POST") return { data: { ...share, token: "a".repeat(64) } };
    if (path === "/api/v1/arena/passport/shares") return { data: { shares: [] } };
    return { error: "Unexpected", status: 500 };
  });
  render(<EngineeringPassportPage />);
  expect(await screen.findByText("1 verified mission")).toBeInTheDocument();
  expect(screen.getByText("Payment audit")).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "Create public link" });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Public display name"), { target: { value: "Ada" } });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(await screen.findByText(/Link created/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /arena\/passport\/public/ })).toHaveAttribute("href",
    expect.stringContaining("/arena/passport/public/" + "a".repeat(64)));
  expect(button).toBeDisabled();
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/arena/passport/shares", {
    method: "POST", body: JSON.stringify({ consent: true, display_name: "Ada", expires_in_days: 30 }),
  });
});

it("shows only real evidence and surfaces API failure without invented counts", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Unavailable", status: 503 });
  render(<EngineeringPassportPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.queryByText(/verified mission/)).not.toBeInTheDocument();
});

it("revokes an existing link and clears the displayed token", async () => {
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path === "/api/v1/arena/passport") return { data: passport };
    if (path === "/api/v1/arena/passport/shares") return { data: { shares: [share] } };
    if (path.endsWith("/revoke") && options?.method === "POST") return { data: { ...share, active: false, revoked_at: "2026-12-07T00:00:00Z" } };
    return { error: "Unexpected", status: 500 };
  });
  render(<EngineeringPassportPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Revoke link" }));
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/revoke"))).toBe(false);
  fireEvent.click(await screen.findByRole("button", { name: "Revoke" }));
  await waitFor(() => expect(screen.getByText(/Revoked/)).toBeInTheDocument());
  expect(screen.queryByRole("button", { name: "Revoke link" })).not.toBeInTheDocument();
});
