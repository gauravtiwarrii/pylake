"use client";

import { useAuth as useClerkAuth } from "@clerk/nextjs";
import { createContext, useContext, useEffect, useState } from "react";
import { api, registerSessionTokenProvider } from "@/lib/api";

export type User = {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
};

const ProfileContext = createContext<User | null>(null);

export function SessionTokenBridge({ children }: { children: React.ReactNode }) {
  const { getToken, isLoaded, isSignedIn } = useClerkAuth();
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    return registerSessionTokenProvider(getToken);
  }, [getToken, isLoaded, isSignedIn]);
  return <>{children}</>;
}

// Membership APIs use PyLake UUIDs. Load the local profile for workspace consumers.
export function WorkspaceProfile({ children }: { children: React.ReactNode }) {
  const { getToken, isLoaded, isSignedIn } = useClerkAuth();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const unregisterTokenProvider = registerSessionTokenProvider(getToken);
    const controller = new AbortController();
    void api<User>("/api/v1/auth/me", { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.data) setUser(result.data);
      else setError(result.error ?? "Unable to load your workspace profile.");
    });
    return () => {
      controller.abort();
      unregisterTokenProvider();
    };
  }, [getToken, isLoaded, isSignedIn]);

  if (error) return <main className="app-loading"><div role="alert"><h1>Your profile did not load</h1><p>{error}</p></div><button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button></main>;
  if (!user) return <main className="app-loading" role="status">Loading workspace profile…</main>;
  return <ProfileContext.Provider value={user}>{children}</ProfileContext.Provider>;
}

export function useAuth() {
  return { user: useContext(ProfileContext) };
}

export function afterLogin() {
  if (typeof window === "undefined") return "/workspaces";
  const target = window.sessionStorage.getItem("academy-return") ?? "";
  return /^\/academy(?:\/[a-z0-9-]+)*$/.test(target) ? target : "/workspaces";
}
