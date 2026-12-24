"use client";

import { usePathname } from "next/navigation";
import { HubShell } from "@/components/hub/hub-shell";

const links = [
  { label: "Missions", href: "/arena", exact: true }, { label: "Career paths", href: "/arena/career" },
  { label: "Passport", href: "/arena/passport" }, { label: "Competitions", href: "/arena/competitions" }, { label: "Appeals", href: "/arena/appeals" },
];
const footer = [
  { label: "Workspaces", href: "/workspaces" }, { label: "Academy", href: "/academy" }, { label: "Documentation", href: "/docs" }, { label: "Mission authoring", href: "/arena/authoring" },
];

export function ArenaFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // A mission fills the window and brings its own bar. A shared Passport is read by people outside the Arena.
  if (pathname.startsWith("/arena/missions/")) return children;
  const shared = pathname.startsWith("/arena/passport/public/");
  return <HubShell name="Arena" home="/arena" links={shared ? [] : links} footer={shared ? footer.slice(1, 3) : footer}>{children}</HubShell>;
}
