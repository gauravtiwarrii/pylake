import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import EngineeringArenaPage from "./page";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);
const mission = { slug: "payment-duplicate-audit", version: 1, title: "Audit payment references", category: "Data quality",
  difficulty: "Junior Engineer", xp_reward: 100, summary: "Find repeated references", business_context: "Finance needs an audit.",
  problem_statement: "Find repeated references.", acceptance_criteria: ["Return the required columns"],
  columns: [], rows: [], table: "payments", latest_attempt: null };
const draft = { id: "attempt-1", revision: 0, mission_slug: mission.slug, mission_version: 1,
  sql: "", status: "IN_PROGRESS", hint_level: 0 };

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/missions")) return { data: { missions: [mission], coming_soon: [] } };
    if (path.endsWith("/dashboard")) return { data: { rank: "Apprentice", engineer_level: 1, xp: 0,
      completed_missions: 0, active_missions: 0, recent_attempts: [], activity: [], recommendation: null } };
    if (path.endsWith("/attempts")) return { data: draft };
    if (options?.method === "PATCH") {
      const body = JSON.parse(String(options.body));
      return { data: { ...draft, sql: body.sql, revision: body.revision + 1 } };
    }
    return { data: { mode: "run", score: null, passed: null, columns: ["payment_ref"], rows: [], criteria: {}, feedback: "Public example executed." } };
  });
});

it("starts with an empty editor and distinguishes public execution from submission", async () => {
  render(<EngineeringArenaPage />);
  fireEvent.click(await screen.findByRole("button", { name: "New attempt" }));
  const editor = screen.getByRole("textbox", { name: "SQL solution" });
  await waitFor(() => expect(editor).not.toBeDisabled());
  expect(editor).toHaveValue("");
  fireEvent.change(editor, { target: { value: "SELECT * FROM payments" } });
  fireEvent.click(screen.getByRole("button", { name: "Run Code" }));
  await screen.findByText("Public example executed.");
  const calls = vi.mocked(api).mock.calls;
  expect(calls.findIndex(([path, options]) => options?.method === "PATCH"))
    .toBeLessThan(calls.findIndex(([path]) => path.endsWith("/run")));
  expect(calls.some(([path]) => path.endsWith("/submit"))).toBe(false);
  expect(screen.getByRole("button", { name: "Run Tests" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Submit Solution" })).toBeEnabled();
});

it("shows an error with retry rather than invented zero statistics on load failure", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Service unavailable", status: 503 });
  render(<EngineeringArenaPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
  expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  expect(screen.queryByText("VERIFIED XP")).not.toBeInTheDocument();
});

it("does not submit when saving the draft fails", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation(async (path, options) => options?.method === "PATCH"
    ? { error: "Draft changed", status: 409 } : original(path, options));
  render(<EngineeringArenaPage />);
  fireEvent.click(await screen.findByRole("button", { name: "New attempt" }));
  const editor = screen.getByRole("textbox", { name: "SQL solution" });
  await waitFor(() => expect(editor).not.toBeDisabled());
  fireEvent.change(editor, { target: { value: "SELECT * FROM payments" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit Solution" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Draft changed");
  expect(editor).toHaveValue("SELECT * FROM payments");
  expect(vi.mocked(api).mock.calls.some(([path]) => path.endsWith("/submit"))).toBe(false);
});
