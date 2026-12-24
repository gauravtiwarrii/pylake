import {
  BookMarked, BookOpen, Bot, Boxes, CircuitBoard, Database, Fingerprint, GitFork, GraduationCap, Layers3, LayoutDashboard, ListChecks,
  MessageCircleQuestion, Settings2, SquareTerminal, Trophy, Waypoints, Workflow, type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  /** Segment under /workspaces/[id]. Items with `href` leave the workspace instead. */
  path: string;
  href?: string;
  icon: LucideIcon;
  ai?: boolean;
};

export const sections: { name: string; items: NavItem[] }[] = [
  { name: "Workspace", items: [
    { label: "Overview", path: "", icon: LayoutDashboard },
    { label: "Data Explorer", path: "data", icon: Database },
    { label: "Lakehouse", path: "lakehouse", icon: Layers3 },
    { label: "SQL Workspace", path: "sql", icon: SquareTerminal },
    { label: "Pipelines", path: "pipelines", icon: Workflow },
    { label: "Catalog", path: "catalog", icon: BookOpen },
  ] },
  { name: "Intelligence", items: [
    { label: "AI Copilot", path: "ai", icon: Bot, ai: true },
    { label: "Ask Lakehouse", path: "ask", icon: MessageCircleQuestion, ai: true },
    { label: "Autopilot", path: "autopilot", icon: CircuitBoard, ai: true },
  ] },
  { name: "Operations", items: [
    { label: "Data Quality", path: "quality", icon: ListChecks },
    { label: "Impact", path: "impact", icon: GitFork },
    { label: "Audit log", path: "audit", icon: Fingerprint },
    { label: "Settings", path: "settings", icon: Settings2 },
  ] },
  { name: "Learn and practice", items: [
    { label: "Engineering Arena", path: "", href: "/arena", icon: Trophy },
    { label: "Academy", path: "", href: "/academy", icon: GraduationCap },
    { label: "Career paths", path: "", href: "/arena/career", icon: Waypoints },
    { label: "Documentation", path: "", href: "/docs", icon: BookMarked },
  ] },
];

export const directoryItem: NavItem = { label: "Workspaces", icon: Boxes, path: "" };

export function currentItem(page: string) {
  return sections.flatMap((section) => section.items).find((item) => !item.href && item.path === page);
}
