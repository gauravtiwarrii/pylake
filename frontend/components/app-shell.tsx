"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth, useSession, RedirectToSignIn, TaskChooseOrganization, TaskResetPassword, TaskSetupMFA, SignOutButton } from "@clerk/nextjs";
import { SessionTokenBridge, WorkspaceProfile } from "./auth-provider";

const WorkspaceShell = dynamic(() => import("./workspace-shell"), { loading: () => <LoadingWorkspace /> });

function LoadingWorkspace() {
  return <main className="app-loading" role="status"><span className="progress" data-indeterminate style={{ width: 120 }}><i /></span>Opening workspace…</main>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/arena/passport/public/")) return <>{children}</>;
  if (!pathname.startsWith("/workspaces") && !pathname.startsWith("/arena")) return <>{children}</>;
  return <ProtectedAppShell pathname={pathname}>{children}</ProtectedAppShell>;
}

function ProtectedAppShell({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const { userId, isLoaded } = useAuth();
  const { session, isLoaded: sessionLoaded } = useSession();
  if (!isLoaded || !sessionLoaded) return <LoadingWorkspace />;
  if (session?.currentTask) {
    const task = session.currentTask.key;
    return <main className="app-loading" aria-label="Complete sign-in">
      <h1>Complete your sign-in</h1>
      {task === "choose-organization" ? <TaskChooseOrganization redirectUrlComplete={pathname} />
        : task === "reset-password" ? <TaskResetPassword redirectUrlComplete={pathname} />
        : task === "setup-mfa" ? <TaskSetupMFA redirectUrlComplete={pathname} />
        : <p>Your account has a required sign-in step. Sign out and sign in again to continue.</p>}
      <SignOutButton><button type="button" className="btn">Sign out</button></SignOutButton>
    </main>;
  }
  if (!userId) return <RedirectToSignIn />;
  if (pathname.startsWith("/arena")) return <SessionTokenBridge>{children}</SessionTokenBridge>;
  return (
    <WorkspaceProfile key={userId}>
      <WorkspaceShell key={pathname.split("/")[2] ?? "directory"}>{children}</WorkspaceShell>
    </WorkspaceProfile>
  );
}
