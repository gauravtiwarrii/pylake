"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowUpRight, Boxes, Check, ChevronRight, ChevronsUpDown, Maximize2, Menu as MenuIcon, MoonStar, PanelLeftClose, PanelLeftOpen, Plus,
  Search, Sparkles, SquareTerminal, Upload, WifiOff, Workflow, X,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import { PyLakeIcon, PyLakeLogo } from "./pylake-brand";
import { AIPageContextProvider, useCurrentAIPageContext } from "./ai-page-context";
import { currentItem, directoryItem, sections } from "./workspace-navigation";
import { AccountMenu, ThemeButton } from "./account-menu";
import { useShortcut } from "./platform-shortcut";
import { Menu } from "@/components/ui/menu";
import { Splitter, usePaneSize } from "@/components/ui/split";
import { EmptyState } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import type { Command } from "./command-palette";

const Palette = dynamic(() => import("./command-palette").then((module) => module.CommandPalette));
const Chat = dynamic(() => import("./ai-copilot-chat").then((module) => module.AICopilotChat), {
  loading: () => <p role="status" className="card-pad muted">Opening Copilot…</p>,
});
type Workspace = { id: string; name: string; slug: string };

const closeOpenDetails = (except?: Node) =>
  document.querySelectorAll<HTMLDetailsElement>(".app-shell details.app-switch[open]").forEach((element) => {
    if (!except || !element.contains(except)) element.open = false;
  });

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const shortcut = useShortcut("K");
  const routeId = pathname.split("/")[2];
  const [missing, setMissing] = useState("");
  // A workspace that is gone, or that this person cannot see, gets the plain shell and one explanation.
  const workspaceId = routeId && routeId !== missing ? routeId : undefined;
  const page = pathname.split("/")[3] ?? "";
  const base = workspaceId ? "/workspaces/" + workspaceId : "/workspaces";
  const context = useCurrentAIPageContext(pathname);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [listed, setListed] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [commands, setCommands] = useState(false);
  const [panel, setPanel] = useState(false);
  const [suggestion, setSuggestion] = useState<{ text: string; version: number }>({ text: "", version: 0 });
  const [offline, setOffline] = useState(false);
  const pane = usePaneSize("copilot", 420, 340, 760);
  const drawer = useRef<HTMLDialogElement>(null);
  const current = workspaces.find((item) => item.id === workspaceId);
  const active = (workspaceId ? currentItem(page) : undefined) ?? directoryItem;
  const url = (part: string) => base + (part ? "/" + part : "");

  const loadWorkspaces = useCallback(async () => {
    const result = await api<Workspace[]>("/api/v1/workspaces");
    if (result.data) { setWorkspaces(result.data); setListed(true); }
  }, []);
  const directory = !routeId;
  useEffect(() => {
    const timer = setTimeout(() => void loadWorkspaces(), 0);
    return () => clearTimeout(timer);
  }, [loadWorkspaces, directory]);
  const unknown = listed && !!routeId && !workspaces.some((item) => item.id === routeId);
  useEffect(() => {
    if (!unknown) return;
    let live = true;
    void api(`/api/v1/workspaces/${encodeURIComponent(routeId)}`).then((result) => { if (live && [403, 404, 422].includes(result.status ?? 0)) setMissing(routeId); });
    return () => { live = false; };
  }, [unknown, routeId]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setCollapsed(localStorage.getItem("pylake-sidebar") === "collapsed");
      setOffline(!navigator.onLine);
    }, 0);
    const connectivity = () => setOffline(!navigator.onLine);
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommands((open) => !open);
        drawer.current?.close();
      }
      if (event.key === "Escape") closeOpenDetails();
    };
    const onPointer = (event: PointerEvent) => closeOpenDetails(event.target as Node);
    const openCopilot = (event: Event) => {
      setPanel(true);
      const text = (event as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (text) setSuggestion((value) => ({ text, version: value.version + 1 }));
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("pylake:copilot", openCopilot);
    window.addEventListener("pylake:workspaces", loadWorkspaces);
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pylake:copilot", openCopilot);
      window.removeEventListener("pylake:workspaces", loadWorkspaces);
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
    };
  }, [loadWorkspaces]);

  const toggle = () => setCollapsed((value) => {
    localStorage.setItem("pylake-sidebar", value ? "expanded" : "collapsed");
    return !value;
  });
  const closeMenus = () => { drawer.current?.close(); closeOpenDetails(); };

  const commandItems: Command[] = [
    ...(workspaceId ? [
      { label: "Upload a dataset", group: "Create", icon: Upload, run: () => router.push(url("data") + "?upload=1") },
      { label: "Write a SQL query", group: "Create", icon: SquareTerminal, run: () => router.push(url("sql")) },
      { label: "Create a pipeline", group: "Create", icon: Workflow, run: () => router.push(url("pipelines") + "?new=1") },
      { label: "Ask Copilot about this page", group: "Action", icon: Sparkles, run: () => setPanel(true) },
    ] : []),
    ...sections.flatMap((section) => section.items
      .filter((item) => workspaceId || item.href)
      .map((item) => ({ label: item.label, group: section.name, icon: item.icon, run: () => router.push(item.href ?? url(item.path)) }))),
    ...workspaces.map((item) => ({ label: item.name, group: "Switch workspace", icon: Boxes, run: () => router.push("/workspaces/" + item.id) })),
    { label: "All workspaces", group: "Workspace", icon: Boxes, run: () => router.push("/workspaces") },
    { label: `Use ${theme === "dark" ? "light" : "dark"} theme`, group: "Preference", icon: MoonStar, run: () => setTheme(theme === "dark" ? "light" : "dark") },
  ];

  function sidebar(compact: boolean, mobile = false) {
    return <>
      <div className="app-brand">
        <Link aria-label="PyLake workspaces" href="/workspaces" onClick={closeMenus}>{compact ? <PyLakeIcon size={26} /> : <PyLakeLogo size={27} />}</Link>
        {mobile && <button type="button" className="btn btn-icon btn-ghost" aria-label="Close navigation" onClick={closeMenus}><X size={17} aria-hidden /></button>}
      </div>
      {workspaceId && <details className="app-switch">
        <summary aria-label={`Switch workspace, current: ${current?.name ?? "loading"}`} title={compact ? current?.name : undefined}>
          <span className="app-monogram" aria-hidden data-letter={current?.name.slice(0, 1).toUpperCase() ?? "·"} />
          {!compact && <><span className="truncate-1">{current?.name ?? "Loading…"}</span><ChevronsUpDown size={14} aria-hidden /></>}
        </summary>
        <div className="menu"><div className="menu-label">Workspaces</div>
          {workspaces.map((item) => <Link className="menu-item" onClick={closeMenus} key={item.id} href={"/workspaces/" + item.id} aria-current={item.id === workspaceId ? "true" : undefined}>
            <span className="app-monogram" aria-hidden data-letter={item.name.slice(0, 1).toUpperCase()} /><span className="truncate-1">{item.name}</span>{item.id === workspaceId && <Check size={14} aria-hidden />}</Link>)}
          <hr /><Link className="menu-item" onClick={closeMenus} href="/workspaces"><Boxes size={15} aria-hidden />All workspaces</Link>
          <Link className="menu-item" onClick={closeMenus} href="/workspaces?new=1"><Plus size={15} aria-hidden />New workspace</Link>
        </div>
      </details>}
      <nav className="app-nav" aria-label={mobile ? "Mobile workspace navigation" : "Workspace navigation"}>
        {!workspaceId && <Link href="/workspaces" aria-current="page" data-tip="Workspaces" aria-label="Workspaces" onClick={closeMenus}><Boxes size={16} strokeWidth={1.7} aria-hidden />{!compact && "Workspaces"}</Link>}
        {sections.filter((section) => workspaceId || section.items.every((item) => item.href)).map((section) => <div key={section.name} className="app-navgroup" role="group" aria-label={section.name}>
          {!compact && <p aria-hidden>{section.name}</p>}
          {section.items.map((item) => <Link key={item.label} href={item.href ?? url(item.path)} onClick={closeMenus} data-tip={item.label} aria-label={compact ? item.label : undefined}
            data-ai={item.ai || undefined} aria-current={workspaceId && !item.href && page === item.path ? "page" : undefined}>
            <item.icon size={16} strokeWidth={1.7} aria-hidden />{!compact && item.label}{!compact && item.href && <ArrowUpRight className="out" size={13} aria-hidden />}
          </Link>)}
        </div>)}
      </nav>
      {!mobile && <div className="app-rail-foot"><button type="button" onClick={toggle} data-tip="Expand sidebar" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}>
        {compact ? <PanelLeftOpen size={16} aria-hidden /> : <><PanelLeftClose size={16} aria-hidden />Collapse</>}</button></div>}
    </>;
  }

  return <div className="app-shell" data-compact={collapsed} data-panel={panel && !!workspaceId} style={{ "--panel-width": pane.size + "px" } as CSSProperties}>
    <a className="app-skip" href="#workspace-content">Skip to content</a>
    <aside className="app-rail">{sidebar(collapsed)}</aside>
    <dialog ref={drawer} className="app-drawer" aria-label="Workspace menu" onClick={(event) => { if (event.target === event.currentTarget) drawer.current?.close(); }}><div>{sidebar(false, true)}</div></dialog>
    <div className="app-work">
      <header className="app-bar">
        <button type="button" className="btn btn-icon btn-ghost app-hamburger" aria-label="Open navigation" onClick={() => drawer.current?.showModal()}><MenuIcon size={18} aria-hidden /></button>
        <nav className="app-crumb" aria-label="Breadcrumb">
          {workspaceId && <><Link className="app-crumb-parent" href={base}>{current?.name ?? "Workspace"}</Link><ChevronRight className="app-crumb-parent" size={13} aria-hidden /></>}
          <strong aria-current="page">{active.label}</strong>
        </nav>
        <div className="app-tools">
          <button type="button" className="app-search" aria-label={`Search ${shortcut}`} aria-haspopup="dialog" onClick={() => setCommands(true)}><Search size={15} aria-hidden /><span>Search</span>{" "}<kbd className="kbd">{shortcut}</kbd></button>
          {workspaceId && <Menu label="Create" trigger={<Plus size={17} aria-hidden />} items={[
            { label: "Upload dataset", icon: Upload, onSelect: () => router.push(url("data") + "?upload=1") },
            { label: "SQL query", icon: SquareTerminal, onSelect: () => router.push(url("sql")) },
            { label: "Pipeline", icon: Workflow, onSelect: () => router.push(url("pipelines") + "?new=1") },
          ]} />}
          {workspaceId && page !== "ai" && <button type="button" className="btn btn-ai" aria-expanded={panel} aria-label={panel ? "Close AI Copilot" : "Open AI Copilot"} onClick={() => setPanel(!panel)}><Sparkles size={15} aria-hidden /><span>Copilot</span></button>}
          <ThemeButton />
          <AccountMenu settingsHref={workspaceId ? url("settings") : undefined} />
        </div>
      </header>
      {offline && <div role="status" className="app-notice"><WifiOff size={15} aria-hidden />You’re offline. Reconnect to refresh workspace data.</div>}
      <div id="workspace-content" tabIndex={-1} className="app-content" data-view={page || "overview"}>{routeId && routeId === missing ? <main className="page"><EmptyState icon={Boxes} title="You cannot open this workspace" action={<Link className="btn btn-primary" href="/workspaces">See your workspaces</Link>}>It was deleted, or you are not a member. If someone shared this link with you, ask them to add you in the workspace settings.</EmptyState></main> : children}</div>
    </div>
    {commands && <Palette workspaceId={workspaceId} commands={commandItems} close={() => setCommands(false)} />}
    {panel && workspaceId && <aside aria-label="AI Copilot" className="app-copilot">
      <Splitter pane={pane} label="Copilot width" reverse />
      <div>
        <div className="app-copilot-head"><Sparkles size={16} aria-hidden /><strong>Copilot</strong><span className="badge" data-tone="ai">{active.label}</span>
          <Link className="btn btn-icon btn-sm btn-ghost" href={url("ai")} aria-label="Open Copilot full page" title="Open full page" onClick={() => setPanel(false)}><Maximize2 size={14} aria-hidden /></Link>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Close AI Copilot" onClick={() => setPanel(false)}><X size={16} aria-hidden /></button>
        </div>
        <Chat workspaceId={workspaceId} compact pageContext={context} suggestion={suggestion} />
      </div>
    </aside>}
  </div>;
}

export default function WorkspaceShell({ children }: { children: ReactNode }) {
  return <AIPageContextProvider><Shell>{children}</Shell></AIPageContextProvider>;
}
