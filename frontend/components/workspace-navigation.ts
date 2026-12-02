import { Activity, AudioLines, BookOpen, Braces, CircuitBoard, Database, Fingerprint, GitFork, Layers3, LayoutDashboard, ListChecks, Settings2, Sparkles, Workflow } from "lucide-react";

export const sections = [
  { name: "Workspace", items: [
    { label:"Overview", path:"", icon:LayoutDashboard },
    { label:"Dataset Explorer", path:"data", icon:Database },
    { label:"Lakehouse", path:"lakehouse", icon:Layers3 },
    { label:"Data Catalog", path:"catalog", icon:BookOpen },
  ]},
  { name: "Engineering", items: [
    { label:"SQL Studio", path:"sql", icon:Braces },
    { label:"Pipeline Studio", path:"pipelines", icon:Workflow },
    { label:"Data Quality", path:"quality", icon:ListChecks },
    { label:"Impact Simulator", path:"impact", icon:GitFork },
  ]},
  { name: "Intelligence", items: [
    { label:"Ask Lakehouse", path:"ask", icon:AudioLines },
    { label:"AI Copilot", path:"ai", icon:Sparkles },
    { label:"Autopilot", path:"autopilot", icon:CircuitBoard },
  ]},
  { name: "Administration", items: [
    { label:"Audit Logs", path:"audit", icon:Fingerprint },
    { label:"Settings", path:"settings", icon:Settings2 },
  ]},
];
export const directoryItem = { label:"Workspaces", icon:Activity, path:"" };

