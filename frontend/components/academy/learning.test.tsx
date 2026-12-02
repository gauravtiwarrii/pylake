import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { afterLogin } from "@/components/auth-provider";
import { Verification } from "./verification";
import { CompletenessDiagram, FieldGuide } from "./field-guide";

vi.mock("@/lib/api", () => ({ api: vi.fn() }));

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
});
it("keeps recorded zeroes distinct from missing deliveries", () => {
  render(<CompletenessDiagram />);
  fireEvent.click(screen.getByLabelText("Replay the incomplete order"));
  expect(screen.getByText("3 − 1")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Receive a measured zero"));
  expect(screen.getByText("4 − 2")).toBeInTheDocument();
});
it("moves between registered images with their corresponding annotations", () => {
  render(<FieldGuide course="receiving-retail-orders" lesson="receive-a-delivery" />);
  expect(screen.getByRole("button", { name: "Previous image" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Next image" }));
  expect(screen.getByRole("button", { name: "Enlarge Submit the retail delivery" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Next image" })).toBeDisabled();
});
it("returns the learner to a local course route after signing in", () => {
  window.sessionStorage.setItem(
    "academy-return",
    "/academy/courses/introduction-to-data-engineering/lab",
  );
  expect(afterLogin()).toBe(
    "/academy/courses/introduction-to-data-engineering/lab",
  );
  for (const target of [
    "//example.org",
    "/academy/../workspaces",
    "https://example.org/academy",
  ]) {
    window.sessionStorage.setItem("academy-return", target);
    expect(afterLogin()).toBe("/workspaces");
  }
});
it("displays an unavailable credential without displaying learner data", async () => {
  vi.mocked(api).mockResolvedValue({
    status: 404,
    error: "No public credential is available for this identifier.",
  });
  render(<Verification id="private" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No public credential",
  );
  expect(screen.queryByText(/Credential ID/)).toBeNull();
});
it("displays the issuer's current credential status", async () => {
  vi.mocked(api).mockResolvedValue({
    data: {
      id: "issued",
      recipient: "Sample Learner",
      course: "Introduction",
      issued_at: "2026-12-02",
      curriculum_version: 1,
      status: "Revoked",
    },
  });
  render(<Verification id="issued" />);
  expect(
    await screen.findByRole("heading", { name: "Revoked" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Sample Learner")).toBeInTheDocument();
});
