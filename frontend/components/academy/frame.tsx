"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HubShell, type HubLink } from "@/components/hub/hub-shell";

const academy: HubLink[] = [
  { label: "Learning paths", href: "/academy/paths" }, { label: "Courses", href: "/academy/courses" }, { label: "My learning", href: "/academy/dashboard" },
];
const docs: HubLink[] = [
  { label: "Guides", href: "/docs", exact: true }, { label: "API reference", href: "/docs/api" }, { label: "Desktop app", href: "/desktop" },
];
const elsewhere: HubLink[] = [{ label: "Workspaces", href: "/workspaces" }, { label: "Engineering Arena", href: "/arena" }];

export function AcademyFrame({ children }: { children: React.ReactNode }) {
  return <HubShell name="Academy" home="/academy" links={academy} footer={[...elsewhere, { label: "Documentation", href: "/docs" }]}>{children}</HubShell>;
}

export function DocsFrame({ children }: { children: React.ReactNode }) {
  return <HubShell name="Docs" home="/docs" links={docs} footer={[...elsewhere, { label: "Academy", href: "/academy" }]}>{children}</HubShell>;
}

/** Certificate records are read by people who may never have used PyLake, so they get no app navigation. */
export function RecordFrame({ children }: { children: React.ReactNode }) {
  return <HubShell name="Academy" home="/academy" links={[]} footer={[{ label: "Academy", href: "/academy" }, { label: "Documentation", href: "/docs" }]}>{children}</HubShell>;
}

/** Unknown addresses inside Academy or the documentation keep their frame. */
export function MissingPage() {
  const inDocs = usePathname().startsWith("/docs");
  return <main className="page"><div className="empty" style={{ minHeight: "50dvh", placeContent: "center" }}>
    <h1>{inDocs ? "There is no guide at this address" : "There is no Academy page at this address"}</h1>
    <p>The link may be old or mistyped.</p>
    <div className="toolbar">{inDocs ? <Link className="btn" href="/docs">All guides</Link> : <><Link className="btn" href="/academy/courses">All courses</Link><Link className="btn btn-ghost" href="/academy">Academy home</Link></>}</div>
  </div></main>;
}
