"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, ChevronDown, Database, Github, GraduationCap, Layers3, Menu, MessageCircleQuestion, MonitorDown, Moon, Route, SquareTerminal, Sun, Trophy, Workflow, X, type LucideIcon } from "lucide-react";
import { PyLakeLogo } from "@/components/pylake-brand";
import { useTheme } from "@/components/theme-provider";
import { repo, repoDoc } from "./links";
import s from "./site.module.css";

type Item = { label: string; text: string; href: string; icon: LucideIcon };
const product: { title: string; ai?: boolean; items: Item[] }[] = [
  { title: "Build", items: [
    { label: "Data Explorer", text: "Upload files and read their schema", href: "/#ingestion", icon: Database },
    { label: "Lakehouse", text: "Versioned Bronze, Silver and Gold tables", href: "/#lakehouse", icon: Layers3 },
    { label: "SQL Workspace", text: "Read-only SQL with history and export", href: "/#sql", icon: SquareTerminal },
    { label: "Pipelines", text: "Steps, checks, schedules and runs", href: "/#pipelines", icon: Workflow },
  ] },
  { title: "Ask and automate", ai: true, items: [
    { label: "AI Copilot", text: "Draft SQL and explain results", href: "/#copilot", icon: Bot },
    { label: "Ask Lakehouse", text: "Questions answered with sources", href: repoDoc("ASK_LAKEHOUSE"), icon: MessageCircleQuestion },
    { label: "Autopilot", text: "Plans you review before they run", href: repoDoc("AUTOPILOT"), icon: Route },
  ] },
  { title: "Learn", items: [
    { label: "Engineering Arena", text: "Practice on realistic missions", href: "/arena", icon: Trophy },
    { label: "Academy", text: "Courses with labs and certificates", href: "/academy", icon: GraduationCap },
    { label: "PyLake Desktop", text: "Local SQL on Windows, in preview", href: "/desktop", icon: MonitorDown },
  ] },
];
const links = [["Arena", "/arena"], ["Academy", "/academy"], ["Desktop", "/desktop"], ["Docs", "/docs"]];
const outside = (href: string) => href.startsWith("http");

function ProductLinks({ onNavigate }: { onNavigate: () => void }) {
  return <>{product.map((group) => <section key={group.title} data-ai={group.ai || undefined}><h2>{group.title}</h2><ul>{group.items.map(({ label, text, href, icon: Icon }) =>
    <li key={label}><Link href={href} onClick={onNavigate}><Icon size={17} strokeWidth={1.7} aria-hidden /><span><strong>{label}{outside(href) && <ArrowUpRight size={12} aria-label="(on GitHub)" />}</strong><small>{text}</small></span></Link></li>)}</ul></section>)}</>;
}

export function SiteNav() {
  const [open, setOpen] = useState<"product" | "menu" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const { theme, setTheme } = useTheme();
  const close = () => setOpen(null);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(null); (open === "menu" ? burger : trigger).current?.focus(); } };
    const outsideBar = (event: Event) => { if (event.target instanceof Element && !event.target.closest("#site-product, #site-menu, [aria-controls='site-product'], [aria-controls='site-menu']")) setOpen(null); };
    const wide = matchMedia("(min-width: 1000px)");
    const change = () => setOpen(null);
    document.addEventListener("keydown", key); document.addEventListener("pointerdown", outsideBar); document.addEventListener("focusin", outsideBar); wide.addEventListener("change", change);
    if (open === "menu") document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", outsideBar); document.removeEventListener("focusin", outsideBar); wide.removeEventListener("change", change); document.body.style.overflow = ""; };
  }, [open]);

  return <header className={s.nav}>
    <div className={s.navBar}>
      <Link href="/" aria-label="PyLake home" className={s.brand} onClick={close}><PyLakeLogo size={27} /></Link>
      <nav className={s.navLinks} aria-label="Main">
        <button ref={trigger} type="button" aria-expanded={open === "product"} aria-controls="site-product" onClick={() => setOpen(open === "product" ? null : "product")}>Product<ChevronDown size={14} aria-hidden /></button>
        {links.map(([label, href]) => <Link key={href} href={href} onClick={close}>{label}</Link>)}
      </nav>
      <div className={s.navActions}>
        <a href={repo} className="btn btn-icon btn-ghost" aria-label="PyLake on GitHub"><Github size={17} aria-hidden /></a>
        <button type="button" className="btn btn-icon btn-ghost" aria-label={`Use ${theme === "dark" ? "light" : "dark"} theme`} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}</button>
        <Link href="/login" className={`btn btn-ghost ${s.wideOnly}`}>Sign in</Link>
        <Link href="/register" className={`btn btn-primary ${s.startNav}`}>Start building</Link>
        <button ref={burger} type="button" className={`btn btn-icon btn-ghost ${s.burger}`} aria-expanded={open === "menu"} aria-controls="site-menu" aria-label={open === "menu" ? "Close menu" : "Open menu"} onClick={() => setOpen(open === "menu" ? null : "menu")}>{open === "menu" ? <X size={19} aria-hidden /> : <Menu size={19} aria-hidden />}</button>
      </div>
    </div>
    {open === "product" && <div id="site-product" className={s.mega}><div><ProductLinks onNavigate={close} /></div></div>}
    {open === "menu" && <nav id="site-menu" className={s.sheetMenu} aria-label="Menu"><ProductLinks onNavigate={close} />
      <div className={s.sheetFoot}><Link href="/docs" onClick={close}>Documentation</Link><a href={repo}>GitHub</a><Link href="/login" onClick={close}>Sign in</Link><Link href="/register" className="btn btn-primary btn-lg" onClick={close}>Start building<ArrowRight size={16} aria-hidden /></Link></div></nav>}
  </header>;
}
