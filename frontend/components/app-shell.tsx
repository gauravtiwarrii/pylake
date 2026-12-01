"use client";

import { CommandPalette } from "@/components/command-palette";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bot,
  Braces,
  ChevronDown,
  Database,
  FolderKanban,
  LayoutDashboard,
  MessageSquareText,
  Menu,
  Moon,
  Search,
  ScrollText,
  Sparkles,
  Sun,
  Workflow,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/auth-provider";
import { useTheme } from "@/components/theme-provider";
import { PyLakeIcon, PyLakeLogo } from "@/components/pylake-brand";
import { AICopilotChat } from "@/components/ai-copilot-chat";
import {
  AIPageContextProvider,
  useCurrentAIPageContext,
} from "@/components/ai-page-context";

type Workspace = {
  id: string;
  name: string;
  slug: string;
};

const navigation = [
  { label: "Overview", href: "overview", icon: LayoutDashboard },
  { label: "Data Explorer", href: "data", icon: Database },
  { label: "Lakehouse", href: "lakehouse", icon: FolderKanban },
  { label: "SQL Studio", href: "sql", icon: Braces },
  { label: "Ask Lakehouse", href: "ask", icon: MessageSquareText },
  { label: "AI Copilot", href: "ai", icon: Sparkles },
  { label: "Autopilot", href: "autopilot", icon: Bot },
  { label: "Pipelines", href: "pipelines", icon: Workflow },
  { label: "Data Quality", href: "quality", icon: ScrollText },
  { label: "Data Catalog", href: "catalog", icon: Search },
  { label: "Impact Simulator", href: "impact", icon: Workflow },
  { label: "Audit Logs", href: "audit", icon: ScrollText },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AIPageContextProvider>
      <AppShellContent>{children}</AppShellContent>
    </AIPageContextProvider>
  );
}

function AppShellContent({ children }: { children: React.ReactNode }) {
  const { user, loading, refresh } = useAuth();
  const pathname = usePathname();
  const aiPageContext = useCurrentAIPageContext(pathname);
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceMenu, setWorkspaceMenu] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);

  const workspaceId = (() => {
    const match = pathname.match(/^\/workspaces\/([^/]+)/);
    return match?.[1] ?? null;
  })();
  const [commandsOpen, setCommandsOpen] = useState(false);
  useEffect(() => {
    if (!workspaceId || !user) return;
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandsOpen(open => !open);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [workspaceId, user]);
  useEffect(() => {
    const timer = window.setTimeout(() => setCollapsed(localStorage.getItem("pylake-sidebar") === "collapsed"), 0);
    return () => window.clearTimeout(timer);
  }, []);
  function toggleSidebar(next: boolean) {
    setCollapsed(next);
    localStorage.setItem("pylake-sidebar", next ? "collapsed" : "expanded");
  }
  const currentWorkspace = workspaces.find((item) => item.id === workspaceId);
  const publicRoute = pathname === "/login" || pathname === "/register";


  useEffect(() => {
    if (!user) return;
    api<Workspace[]>("/api/v1/workspaces").then((result) => {
      setWorkspaces(result.data ?? []);
    });
  }, [user]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setMobileOpen(false), 0);
    return () => window.clearTimeout(timeout);
  }, [pathname]);

  if (publicRoute || pathname === "/") {
    return <>{children}</>;
  }
  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[var(--background)] text-[var(--muted)]">
        <div className="flex flex-col items-center gap-3">
          <PyLakeLogo size={38} />
          <span className="text-sm">Loading your workspace...</span>
        </div>
      </main>
    );
  }
  if (!user) return <>{children}</>;

  const pageTitle = navigation.find((item) =>
    workspaceId
      ? item.href === "overview"
        ? pathname === `/workspaces/${workspaceId}`
        : pathname.includes(`/${item.href}`)
      : false,
  )?.label ?? "PyLake";

  const logout = async () => {
    await api("/api/v1/auth/logout", { method: "POST" });
    await refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {mobileOpen && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`fixed bottom-0 left-0 top-0 z-50 flex flex-col border-r border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-soft)] transition-[width,transform] duration-200 motion-reduce:transition-none ${
          collapsed ? "w-[72px]" : "w-[248px]"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <div className={`flex h-16 items-center border-b border-[var(--border)] ${collapsed ? "justify-center" : "justify-between px-4"}`}>
          <Link href="/workspaces" className="flex items-center gap-2.5" aria-label="PyLake workspaces">
            {collapsed ? <PyLakeIcon size={34} /> : <PyLakeLogo size={32} theme={theme} />}
            {!collapsed && <span className="text-[9px] font-medium uppercase tracking-[0.18em] text-[var(--muted)]">Lakehouse</span>}
          </Link>
          {!collapsed && (
            <button className="hidden size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-hover)] lg:grid" onClick={() => toggleSidebar(true)} aria-label="Collapse sidebar">
              <X size={15} />
            </button>
          )}
        </div>

        {workspaceId && (
          <div className="relative px-2 py-3">
            <button
              aria-label="Switch workspace" aria-expanded={workspaceMenu}
              onClick={() => setWorkspaceMenu((value) => !value)}
              className={`flex h-10 w-full items-center rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--border-strong)] ${collapsed ? "justify-center" : "justify-between px-3"}`}
            >
              {!collapsed && (
                <>
                  <span className="min-w-0 truncate text-sm">{currentWorkspace?.name ?? "Workspace"}</span>
                  <ChevronDown size={14} className="text-[var(--muted)]" />
                </>
              )}
              {collapsed && <Database size={16} />}
            </button>
            {workspaceMenu && (
              <div className="absolute left-2 w-56 top-14 z-20 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl">
                {workspaces.map((workspace) => (
                  <button
                    key={workspace.id}
                    onClick={() => {
                      setWorkspaceMenu(false);
                      router.push(`/workspaces/${workspace.id}`);
                    }}
                    className="flex h-9 w-full items-center rounded-md px-2.5 text-left text-sm hover:bg-[var(--surface-hover)]"
                  >
                    {workspace.name}
                  </button>
                ))}
                <Link href="/workspaces" className="mt-1 flex h-9 items-center rounded-md px-2.5 text-sm text-[var(--muted)] hover:bg-[var(--surface-hover)]">
                  Manage workspaces
                </Link>
              </div>
            )}
          </div>
        )}

        {workspaceId && (
          <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-3" aria-label="Workspace navigation">
            {navigation.map((item) => {
              const Icon = item.icon;
              const href = item.href === "overview"
                ? `/workspaces/${workspaceId}`
                : `/workspaces/${workspaceId}/${item.href}`;
              const active = item.href === "overview"
                ? pathname === `/workspaces/${workspaceId}`
                : pathname.includes(`/${item.href}`);
              return (
                <Link
                  key={item.label}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  aria-label={item.label}
                  title={collapsed ? item.label : undefined}
                  className={`mb-1 flex h-9 items-center rounded-md text-sm transition-colors ${collapsed ? "justify-center" : "gap-3 px-3"} ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  }`}
                >
                  <Icon size={17} strokeWidth={1.8} />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        )}

        {collapsed && (
          <button onClick={() => toggleSidebar(false)} className="mx-auto mb-3 grid size-9 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-hover)]" aria-label="Expand sidebar">
            <Menu size={16} />
          </button>
        )}
      </aside>

      <div className={`transition-[margin] duration-200 ${collapsed ? "lg:ml-[72px]" : "lg:ml-[248px]"}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_92%,transparent)] px-4 backdrop-blur-xl md:px-6">
          <button className="mr-3 grid size-9 place-items-center rounded-md border border-[var(--border)] lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div className="min-w-0">
            {currentWorkspace && <p className="truncate text-xs text-[var(--muted)]">{currentWorkspace.name}</p>}
            <h1 className="truncate text-sm font-semibold">{pageTitle}</h1>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {workspaceId && (
              <button onClick={() => setCommandsOpen(true)} aria-label="Search workspace commands" className="flex h-9 md:w-52 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--muted)] md:flex">
                <Search size={15} />
                <span className="hidden md:block flex-1 text-left">Search...</span>
                <kbd className="hidden md:block rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px]">Ctrl / ⌘ K</kbd>
              </button>
            )}
            {workspaceId && (
              <button
                onClick={() => setAiPanelOpen((value) => !value)}
                aria-expanded={aiPanelOpen}
                aria-label={aiPanelOpen ? "Close AI Copilot" : "Open AI Copilot"}
                className={`grid size-9 place-items-center rounded-md transition-colors ${aiPanelOpen ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--surface-hover)]"}`}
              >
                <Sparkles size={16} />
              </button>
            )}
            <button
              className="grid size-9 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-hover)]"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <div className="relative">
              <button aria-label="Account menu" aria-expanded={userMenu} onClick={() => setUserMenu((value) => !value)} className="ml-1 flex h-9 items-center gap-2 rounded-md px-1.5 hover:bg-[var(--surface-hover)]">
                <div className="grid size-7 place-items-center rounded-full border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">{user.full_name?.slice(0, 1).toUpperCase()}</div>
              </button>
              {userMenu && (
                <div className="absolute right-0 top-11 w-56 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
                  <div className="border-b border-[var(--border)] px-2 pb-2">
                    <p className="truncate text-sm font-medium">{user.full_name}</p>
                    <p className="truncate text-xs text-[var(--muted)]">{user.email}</p>
                  </div>
                  <button onClick={logout} className="mt-1 h-9 w-full rounded-md px-2 text-left text-sm hover:bg-[var(--surface-hover)]">Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="min-w-0">{children}</div>
      </div>
      {workspaceId && commandsOpen && <CommandPalette close={() => setCommandsOpen(false)} commands={[
        ...navigation.map(item => ({ label: item.label, run: () => router.push(item.href === "overview" ? `/workspaces/${workspaceId}` : `/workspaces/${workspaceId}/${item.href}`) })),
        ...workspaces.map(w => ({ label: `Switch to ${w.name} (${w.slug})`, run: () => router.push(`/workspaces/${w.id}`) })),
        ...(["light", "dark"] as const).map(value => ({ label: `Use ${value} theme`, run: () => setTheme(value) })),
        { label: "Create a workspace", run: () => router.push("/workspaces") },
        { label: "Open Copilot panel", run: () => setAiPanelOpen(true) },
      ]} />}
      {workspaceId && aiPanelOpen && (
        <section aria-label="AI Copilot panel" className="fixed bottom-4 right-4 z-[60] copilot-panel w-[min(440px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--background)] shadow-2xl">
          <div className="flex h-11 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-3">
            <p className="flex items-center gap-2 text-xs font-semibold"><Sparkles size={14} className="text-[var(--accent)]" /> PyLake AI Copilot</p>
            <div className="flex items-center gap-3">
              <Link href={`/workspaces/${workspaceId}/ai`} onClick={() => setAiPanelOpen(false)} className="text-[10px] text-[var(--muted)] hover:text-[var(--accent)]">Open full page</Link>
              <button onClick={() => setAiPanelOpen(false)} aria-label="Close AI Copilot" className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">Close</button>
            </div>
          </div>
          <AICopilotChat key={workspaceId} workspaceId={workspaceId} compact pageContext={aiPageContext} />
        </section>
      )}
    </div>
  );
}
