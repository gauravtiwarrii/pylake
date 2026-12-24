"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, Braces, Monitor, Search, SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/feedback";
import { guides } from "./guides";
import s from "./docs.module.css";

const anchor = (heading: string) => heading.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");

export function DocsNav() {
  const pathname = usePathname();
  return <nav className={s.nav} aria-label="Documentation pages"><h2>Guides</h2>
    <ul>{guides.map((guide) => <li key={guide.slug}><Link href={"/docs/" + guide.slug} aria-current={pathname === "/docs/" + guide.slug ? "page" : undefined}>{guide.title}</Link></li>)}</ul>
    <h2>Reference</h2><ul><li><Link href="/docs/api" aria-current={pathname === "/docs/api" ? "page" : undefined}>API reference</Link></li><li><Link href="/desktop">PyLake Desktop</Link></li></ul></nav>;
}

export function GuideList() {
  const [filter, setFilter] = useState("");
  const query = useDeferredValue(filter.trim().toLowerCase());
  const matches = guides.flatMap((guide) => {
    const sections = query ? guide.sections.filter((section) => section.join(" ").toLowerCase().includes(query)) : [];
    return !query || sections.length || `${guide.title} ${guide.summary}`.toLowerCase().includes(query) ? [{ guide, sections }] : [];
  });
  return <main className={`page ${s.home}`}>
    <h1>Documentation</h1>
    <div className={`search ${s.search}`}><Search size={16} aria-hidden /><input className="input" type="search" aria-label="Search guides" placeholder="Search guides" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
    {matches.length ? <ul className={s.guides}>{matches.map(({ guide, sections }) => <li key={guide.slug}><Link href={"/docs/" + guide.slug}><h2>{guide.title}</h2></Link><p>{guide.summary}</p>
      <ul>{(query && sections.length ? sections : guide.sections).map(([heading]) => <li key={heading}><Link href={`/docs/${guide.slug}#${anchor(heading)}`}>{heading}</Link></li>)}</ul></li>)}</ul>
      : <EmptyState icon={SearchX} title="No guides match" action={<button type="button" className="btn" onClick={() => setFilter("")}>Clear search</button>}>Endpoints are searched separately in the <Link className="link" href="/docs/api">API reference</Link>.</EmptyState>}
    <ul className={s.more}>
      <li><Link href="/docs/api"><Braces size={18} aria-hidden /><span><strong>API reference</strong><span>Every operation the server exposes, generated from the running application.</span></span><ArrowRight size={15} aria-hidden /></Link></li>
      <li><Link href="/desktop"><Monitor size={18} aria-hidden /><span><strong>PyLake Desktop</strong><span>Release status, requirements and installation for the Windows app.</span></span><ArrowRight size={15} aria-hidden /></Link></li>
    </ul>
  </main>;
}

export function GuidePage({ slug }: { slug: string }) {
  const index = guides.findIndex((item) => item.slug === slug);
  const guide = guides[index], previous = guides[index - 1], next = guides[index + 1];
  return <main className={`page ${s.layout}`}><DocsNav />
    <article className={s.guide}><h1>{guide.title}</h1><p className={s.lead}>{guide.summary}</p>
      {guide.sections.map(([heading, body]) => <section key={heading} id={anchor(heading)}><h2><a href={"#" + anchor(heading)}>{heading}</a></h2><p>{body}</p></section>)}
      <nav className={s.turn} aria-label="More guides">{previous ? <Link href={"/docs/" + previous.slug}><small><ArrowLeft size={13} aria-hidden />Previous</small><strong>{previous.title}</strong></Link> : <span />}
        {next && <Link href={"/docs/" + next.slug}><small>Next<ArrowRight size={13} aria-hidden /></small><strong>{next.title}</strong></Link>}</nav></article>
    <aside className={s.outline}><h2>On this page</h2><ul>{guide.sections.map(([heading]) => <li key={heading}><a href={"#" + anchor(heading)}>{heading}</a></li>)}</ul><Link className="btn btn-sm" href="/academy">Open Academy</Link></aside>
  </main>;
}
