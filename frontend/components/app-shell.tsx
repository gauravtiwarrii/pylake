"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth, RedirectToSignIn } from "@clerk/nextjs";
import { WorkspaceProfile } from "./auth-provider";

const WorkspaceShell = dynamic(() => import("./workspace-shell"), { loading: () => <LoadingWorkspace /> });

function LoadingWorkspace() {
  return <main className="obs-loading" role="status"><span className="obs-skeleton" />Opening workspace…</main>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { userId, isLoaded } = useAuth();
  if (!pathname.startsWith("/workspaces")) return <>{children}</>;
  if (!isLoaded) return <LoadingWorkspace />;
  if (!userId) return <RedirectToSignIn />;
  return (
    <WorkspaceProfile key={userId}>
      <WorkspaceShell key={pathname.split("/")[2] ?? "directory"}>{children}</WorkspaceShell>
    </WorkspaceProfile>
  );
}
