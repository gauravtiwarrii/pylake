import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

const state = vi.hoisted(() => ({ task: "choose-organization" as string | null, userId: null as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/arena" }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, userId: state.userId }),
  useSession: () => ({ isLoaded: true, session: state.task ? { currentTask: { key: state.task } } : null }),
  RedirectToSignIn: () => <p>Redirecting to sign-in</p>,
  TaskChooseOrganization: () => <p>Choose your organization</p>,
  TaskResetPassword: () => <p>Reset your password</p>,
  TaskSetupMFA: () => <p>Set up MFA</p>,
  SignOutButton: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./auth-provider", () => ({
  SessionTokenBridge: ({ children }: { children: React.ReactNode }) => children,
  WorkspaceProfile: ({ children }: { children: React.ReactNode }) => children,
}));
afterEach(cleanup);

it("renders a pending session task without exposing the protected workspace", () => {
  state.task = "choose-organization";
  state.userId = null;
  render(<AppShell><p>Protected mission</p></AppShell>);
  expect(screen.getByText("Choose your organization")).toBeInTheDocument();
  expect(screen.queryByText("Protected mission")).not.toBeInTheDocument();
  expect(screen.queryByText("Redirecting to sign-in")).not.toBeInTheDocument();
});

it("requires sign-in for an anonymous user and renders active sessions", () => {
  state.task = null;
  state.userId = null;
  const view = render(<AppShell><p>Protected mission</p></AppShell>);
  expect(screen.getByText("Redirecting to sign-in")).toBeInTheDocument();
  state.userId = "test-user";
  view.rerender(<AppShell><p>Protected mission</p></AppShell>);
  expect(screen.getByText("Protected mission")).toBeInTheDocument();
});
