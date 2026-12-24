import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, downloadFile } from "@/lib/api";
import { afterLogin } from "@/components/auth-provider";
import { Verification } from "./verification";
import { CompletenessDiagram, FieldGuide } from "./field-guide";

import { Player } from "./player";
import { titleFromSlug } from "./types";

const session = vi.hoisted(() => ({ user: { id: "learner-a" } as { id: string } | null, isLoaded: true }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => session }));
vi.mock("@/lib/api", () => ({ api: vi.fn(), API_URL: "", downloadFile: vi.fn() }));

afterEach(cleanup);

beforeEach(() => {
  session.user = { id: "learner-a" };
  window.sessionStorage.clear();
  vi.clearAllMocks();
});
it("names a course from its address while it loads", () => {
  expect(titleFromSlug("introduction-to-data-engineering")).toBe("Introduction to Data Engineering");
  expect(titleFromSlug("receiving-retail-orders")).toBe("Receiving Retail Orders");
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

it("downloads an owner's private PDF and clears their assessment when the Clerk identity changes", async () => {
  const slug = "receiving-retail-orders";
  const course = { slug, title: "Receiving", lessons: [], assessment: [], passing_percent: 80 };
  const progress = {
    course: slug, lessons: {}, attempts: [], lab_passed: true,
    credential: { id: "issued", public: false, revoked: false },
  };
  vi.mocked(api).mockImplementation(async path => ({
    data: path.endsWith("/me") ? (session.user?.id === "learner-a" ? [progress] : []) : course,
  }));
  const { rerender } = render(<Player slug={slug} section="assessment" />);
  const button = await screen.findByRole("button", { name: "Download certificate PDF" });
  vi.mocked(downloadFile).mockRejectedValueOnce(new Error("Expired"));
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not download your certificate");
  fireEvent.click(button);
  expect(downloadFile).toHaveBeenCalledWith("/api/v1/academy/certificates/issued/pdf", "pylake-issued.pdf");
  expect(screen.queryByRole("link", { name: /Public verification page/ })).toBeNull();

  session.user = { id: "learner-b" };
  rerender(<Player slug={slug} section="assessment" />);
  expect(screen.queryByRole("heading", { name: "Your course certificate" })).toBeNull();
  expect(await screen.findByRole("button", { name: "Enroll in course" })).toBeVisible();
});
