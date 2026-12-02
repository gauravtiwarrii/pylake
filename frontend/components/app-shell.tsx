"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth } from "./auth-provider";

const WorkspaceShell = dynamic(() => import("./workspace-shell"), { loading: () => <LoadingWorkspace /> });

function LoadingWorkspace() {
  return <main className="obs-loading" role="status"><span className="obs-skeleton" />Opening workspace…</main>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  if (!pathname.startsWith("/workspaces")) return <>{children}</>;
  if (loading) return <LoadingWorkspace />;
  if (!user) return <main className="obs-loading" role="status">Opening sign in…</main>;
  return <WorkspaceShell key={pathname.split("/")[2] ?? "directory"}>{children}</WorkspaceShell>;
}
