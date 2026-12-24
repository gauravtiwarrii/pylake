import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import ArenaAppealsPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);
beforeEach(() => { vi.mocked(api).mockReset(); });

const submission = { id: "submission-1", mission_title: "Payment audit", mission_version: 1, score: 40,
  passed: false, evaluated_at: "2026-12-06T00:00:00Z", appeal_id: null };
const appeal = { id: "appeal-1", submission_id: "submission-1", reason: "The expected grouping differs from the written acceptance criteria.",
  created_at: "2026-12-06T00:00:00Z", status: "OPEN", decision: null, grading_evidence_unchanged: true };

it("files an appeal from an owner-scoped graded submission", async () => {
  let filed = false;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path === "/api/v1/arena/appeals/eligible?limit=50") return { data: { submissions: [{ ...submission, appeal_id: filed ? appeal.id : null }], total: 1 } };
    if (path === "/api/v1/arena/appeals" && options?.method === "POST") { filed = true; return { data: appeal }; }
    if (path === "/api/v1/arena/appeals") return { data: { appeals: filed ? [appeal] : [] } };
    if (path === "/api/v1/arena/appeals/reviews") return { error: "Forbidden", status: 403 };
    return { error: "Unexpected", status: 500 };
  });
  render(<ArenaAppealsPage />);
  expect(await screen.findByText("You have not filed any appeals.")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: /Graded submission/ }), { target: { value: submission.id } });
  fireEvent.change(screen.getByRole("textbox", { name: /What looks wrong/ }), { target: { value: appeal.reason } });
  fireEvent.click(screen.getByRole("button", { name: "File appeal" }));
  expect(await screen.findByText(/Appeal filed\./)).toBeInTheDocument();
  expect(screen.getByText(appeal.reason)).toBeInTheDocument();
  expect(screen.queryByText("Forbidden")).not.toBeInTheDocument();
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/arena/appeals", {
    method: "POST", body: JSON.stringify({ submission_id: submission.id, reason: appeal.reason }),
  });
});

it("lets an independent reviewer record a decision without changing the grade", async () => {
  let decided = false;
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path === "/api/v1/arena/appeals/eligible?limit=50") return { data: { submissions: [], total: 0 } };
    if (path === "/api/v1/arena/appeals") return { data: { appeals: [] } };
    if (path === "/api/v1/arena/appeals/reviews") return { data: { appeals: decided ? [] : [appeal] } };
    if (path.endsWith("/decision") && options?.method === "POST") { decided = true; return { data: { ...appeal, status: "UPHELD" } }; }
    return { error: "Unexpected", status: 500 };
  });
  render(<ArenaAppealsPage />);
  expect(await screen.findByText("Review queue")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: /Appeal to review/ }), { target: { value: appeal.id } });
  fireEvent.change(screen.getByRole("combobox", { name: /Appeal decision/ }), { target: { value: "UPHELD" } });
  fireEvent.change(screen.getByRole("textbox", { name: /Review rationale/ }), { target: { value: "The rubric requires a separate remediation review." } });
  fireEvent.click(screen.getByRole("button", { name: "Record decision" }));
  await waitFor(() => expect(screen.getByText(/Decision recorded/)).toBeInTheDocument());
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/arena/appeals/appeal-1/decision", {
    method: "POST", body: JSON.stringify({ decision: "UPHELD", rationale: "The rubric requires a separate remediation review." }),
  });
});

it("does not show fabricated appeals after a failed load", async () => {
  vi.mocked(api).mockResolvedValue({ error: "Unavailable", status: 503 });
  render(<ArenaAppealsPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Unavailable");
  expect(screen.getByText("You have not filed any appeals.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "File appeal" })).not.toBeInTheDocument();
});
