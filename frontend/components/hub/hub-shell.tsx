"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { AccountMenu, ThemeButton } from "@/components/account-menu";
import { PyLakeIcon } from "@/components/pylake-brand";

export type HubLink = { label: string; href: string; exact?: boolean };

/** The account button, or a way in for visitors on public pages. */
export function HubAccount() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return <span style={{ width: 34 }} />;
  return isSignedIn ? <AccountMenu /> : <Link href="/login" className="btn">Sign in</Link>;
}

/** Frame for the areas beside a workspace: Arena, Academy and documentation. */
export function HubShell({ name, home, links, footer, actions, children }: {
  name: string; home: string; links: HubLink[]; footer: HubLink[]; actions?: ReactNode; children: ReactNode;
}) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On a phone the links scroll sideways, so bring the current one into view.
  useEffect(() => {
    const strip = nav.current, link = strip?.querySelector<HTMLElement>("[aria-current]");
    if (strip && link) strip.scrollLeft = link.offsetLeft - (strip.clientWidth - link.clientWidth) / 2;
  }, [pathname]);
  const current = (link: HubLink) => link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(link.href + "/");
  return <div className="hub">
    <a className="app-skip" href="#hub-main">Skip to content</a>
    <header className="hub-bar"><div>
      <span className="hub-brand"><Link href="/" aria-label="PyLake home"><PyLakeIcon size={24} /></Link><i aria-hidden /><Link href={home}>{name}</Link></span>
      {links.length > 0 && <nav ref={nav} className="hub-nav" aria-label={name}>{links.map((link) => <Link key={link.href} href={link.href} aria-current={current(link) ? "page" : undefined}>{link.label}</Link>)}</nav>}
      <div className="toolbar hub-actions">{actions}<ThemeButton /><HubAccount /></div>
    </div></header>
    <div id="hub-main" className="hub-main" tabIndex={-1}>{children}</div>
    <footer className="hub-foot"><nav aria-label="More from PyLake">{footer.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}</nav></footer>
  </div>;
}
