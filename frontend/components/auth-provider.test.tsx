import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionTokenBridge } from "./auth-provider";
import { registerSessionTokenProvider } from "@/lib/api";

const auth = vi.hoisted(() => ({
  getToken: vi.fn(async () => "clerk-session-token"),
  isLoaded: true,
  isSignedIn: true,
}));

vi.mock("@clerk/nextjs", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({
  api: vi.fn(),
  registerSessionTokenProvider: vi.fn(() => vi.fn()),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.mocked(registerSessionTokenProvider).mockClear();
});

it("registers the Clerk token provider for authenticated pages and unregisters on unmount", async () => {
  const unregister = vi.fn();
  vi.mocked(registerSessionTokenProvider).mockReturnValue(unregister);

  const { unmount } = render(<SessionTokenBridge><span>Arena</span></SessionTokenBridge>);
  expect(screen.getByText("Arena")).toBeInTheDocument();
  await waitFor(() => expect(registerSessionTokenProvider).toHaveBeenCalledWith(auth.getToken));

  unmount();
  expect(unregister).toHaveBeenCalledOnce();
});

it("does not register a token provider before Clerk reports an active session", () => {
  auth.isSignedIn = false;
  render(<SessionTokenBridge><span>Arena</span></SessionTokenBridge>);
  expect(registerSessionTokenProvider).not.toHaveBeenCalled();
  auth.isSignedIn = true;
});
