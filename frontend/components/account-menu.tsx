"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Boxes, LogOut, Monitor, Moon, Settings2, Sun, UserRound } from "lucide-react";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { useTheme } from "@/components/theme-provider";

/** Profile, appearance and sign-out. Account details are managed by the identity provider. */
export function AccountMenu({ settingsHref }: { settingsHref?: string }) {
  const { user } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { preference, setTheme } = useTheme();
  const router = useRouter();
  if (!user) return null;
  const items: MenuEntry[] = [
    { kind: "label", label: user.primaryEmailAddress?.emailAddress ?? user.fullName ?? "Signed in" },
    { label: "Account and security", icon: UserRound, onSelect: () => openUserProfile() },
    { label: "All workspaces", icon: Boxes, onSelect: () => router.push("/workspaces") },
    ...(settingsHref ? [{ label: "Workspace settings", icon: Settings2, onSelect: () => router.push(settingsHref) }] : []),
    { kind: "separator" },
    { kind: "label", label: "Appearance" },
    { label: "Dark", icon: Moon, checked: preference === "dark", onSelect: () => setTheme("dark") },
    { label: "Light", icon: Sun, checked: preference === "light", onSelect: () => setTheme("light") },
    { label: "Match system", icon: Monitor, checked: preference === "system", onSelect: () => setTheme("system") },
    { kind: "separator" },
    { label: "Sign out", icon: LogOut, onSelect: async () => {
      try { await signOut({ redirectUrl: "/login" }); } catch { toast("Sign out failed. Try again.", "danger"); }
    } },
  ];
  return <Menu label="Account menu" className="btn btn-icon btn-ghost" items={items}
    trigger={<span className="app-avatar" aria-hidden>{(user.firstName ?? user.fullName ?? "U").trim().slice(0, 1).toUpperCase() || "U"}</span>} />;
}

export function ThemeButton() {
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return <button type="button" className="btn btn-icon btn-ghost" aria-label={`Use ${next} theme`} title={`Use ${next} theme`} onClick={() => setTheme(next)}>
    {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
  </button>;
}
