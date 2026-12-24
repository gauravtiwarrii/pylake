import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import ArenaAuthoringPage from "./page";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));
afterEach(cleanup);
beforeEach(() => { vi.mocked(api).mockReset(); });

it("denies authoring when the server rejects the account", async () => {
  vi.mocked(api).mockResolvedValue({ status: 403, error: "Forbidden" });
  render(<ArenaAuthoringPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("do not have Arena author access");
  expect(screen.queryByLabelText("Mission definition JSON")).not.toBeInTheDocument();
});

it("validates JSON locally and preserves the draft through server validation errors", async () => {
  vi.mocked(api).mockImplementation(async (path, options) => (path.endsWith("/drafts") && !options) || path.endsWith("/reviews")
    ? { data: { drafts: [] } }
    : { status: 422, error: "Exactly five non-empty progressive hints are required." });
  render(<ArenaAuthoringPage />);
  const editor = await screen.findByLabelText("Mission definition JSON");
  fireEvent.change(editor, { target: { value: "{" } });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Invalid JSON");
  expect(vi.mocked(api).mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
  fireEvent.change(editor, { target: { value: '{"slug":"test-mission"}' } });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Exactly five non-empty"));
  expect(editor).toHaveValue('{"slug":"test-mission"}');
});

it("shows review and publication states from persisted drafts", async () => {
  const definition = { slug: "verified-sql", title: "Verified SQL" };
  const draft = { id: "draft-1", slug: "verified-sql", definition, revision: 1,
    status: "APPROVED", author_clerk_id: "author-1", reviewer_clerk_id: "reviewer-2" };
  vi.mocked(api).mockImplementation(async (path, options) => {
    if (path.endsWith("/drafts") && !options) return { data: { drafts: [draft] } };
    if (path.endsWith("/reviews")) return { data: { drafts: [] } };
    if (path.endsWith("/publish")) return { data: { draft: { ...draft, status: "PUBLISHED" }, slug: draft.slug, version: 2 } };
    if (path.endsWith("/versions/verified-sql")) return { data: { slug: draft.slug, selected_version: 2,
      versions: [{ version: 1, evaluator_version: "sql-result-v2", fingerprint: "abc123def456", created_at: "2026-12-05" },
        { version: 2, evaluator_version: "sql-result-v2", fingerprint: "fff123def456", created_at: "2026-12-05" }] } };
    return { error: "Unexpected request" };
  });
  render(<ArenaAuthoringPage />);
  fireEvent.click(await screen.findByRole("button", { name: /verified-sql/ }));
  await waitFor(() => expect(screen.getAllByText("Approved")).toHaveLength(2));
  expect(screen.getByText("Revision 1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Publish reviewed version" }));
  expect(await screen.findByText("Version 2 published.")).toBeInTheDocument();
  expect(screen.getByText("Published")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Published versions" }));
  expect(await screen.findByText("New attempts use version 2")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Active" })).toBeDisabled();
});
