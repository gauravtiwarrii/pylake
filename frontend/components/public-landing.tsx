"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, Boxes, Braces, Check, ChevronDown, Code2, Database, FileText, GitBranch, Github, GraduationCap, Layers3, Menu, Moon, Network, Play, Sparkles, Sun, Users, Workflow, X } from "lucide-react";
import { PyLakeLogo } from "@/components/pylake-brand";
import { useTheme } from "@/components/theme-provider";
import { PublicDemo } from "./public-demo";
import styles from "./public-landing.module.css";

const repo = "https://github.com/gauravtiwarrii/pylake";
const readme = repo + "#readme";
const docs = (file: string) => `${repo}/blob/main/docs/${file}.md`;
const nav = [
  ["Product", "#product"], ["Solutions", "#solutions"], ["Developers", "#developers"],
  ["Resources", "#resources"], ["Desktop", "/desktop"], ["Engineering Arena", "/arena"], ["Academy", "/academy"], ["Documentation", "/docs"],
];

const layers = [
  { name: "Bronze", label: "Raw ingestion", text: "Keep the original upload and its source metadata.", asset: "orders.csv", x: 20, y: 72 },
  { name: "Silver", label: "Refined tables", text: "Clean, type, and version your data as Parquet.", asset: "silver.orders", x: 59, y: 50 },
  { name: "Gold", label: "Analytics-ready", text: "Publish versioned tables for analytics and SQL.", asset: "gold.orders", x: 73, y: 27 },
];
function TerrainExplorer() {
  const [selected, setSelected] = useState(1);
  const layer = layers[selected];
  return <figure className={styles.terrain}>
    <div className={styles.terrainStage} role="img" aria-label={`Lakehouse terrain showing ${layer.name} selected. ${layer.text}`}>
      <div className={styles.terrainImage} />
      <svg className={styles.streams} viewBox="0 0 760 560" aria-hidden="true">
        <path d="M6 356h58l72 41h88l54-31 39 22h90l78-46h126l72-42h74" />
        <path d="m23 383 62 36h103l52 30h77l92-54h93l50-29h112l78-45" />
      </svg>
      <span aria-hidden="true" className={styles.terrainPin} style={{left: layer.x + "%", top: layer.y + "%"}}><i />{layer.asset}</span>
    </div>
    <figcaption>
      <div className={styles.layerTabs} aria-label="Explore lakehouse layers">{layers.map((item, index) =>
        <button type="button" onClick={() => setSelected(index)} aria-pressed={selected === index} key={item.name}><i />{item.name}</button>
      )}</div>
      <span className={styles.terrainDetail} aria-live="polite"><strong>{layer.label}</strong> {layer.text}</span>
    </figcaption>
  </figure>;
}

const capabilities = [
  { title: "Ingest & refine", text: "Bring files into Bronze. Clean, type, and promote new versions without losing the source.", icon: ArrowDownToLine, href: repo + "#milestone-3-data-ingestion" },
  { title: "Query & explore", text: "Write read-only SQL against Silver and Gold tables with a workspace-aware catalog.", icon: Braces, href: "#sql" },
  { title: "Build & operate", text: "Compose pipeline steps, schedule work, and trace a failed run to its recorded evidence.", icon: Workflow, href: "#pipelines" },
];

function ProductFeatures() {
  return <section className={styles.section} id="product">
    <div className={styles.heading}><p className={styles.eyebrow}>Platform capabilities</p><h2>One workspace, from<br />source to insight.</h2></div>
    <div className={styles.caps}>{capabilities.map(({ title, text, icon: Icon, href }) =>
      <a key={title} href={href}><span className={styles.capIcon}><Icon size={23} strokeWidth={1.5} /></span><h3>{title}</h3><p>{text}</p><ArrowUpRight size={16} className={styles.cardArrow} /></a>)}</div>
    <div className={styles.sqlSection} id="sql">
      <div className={styles.heading}><p className={styles.eyebrow}>SQL Studio</p><h2>Explore the data yourself.</h2><p>Choose a query, inspect the source, and run it against eight sample orders.</p></div>
      <PublicDemo />
    </div>
    <div className={styles.products}>
      <article id="pipelines">
        <div className={styles.featureArt} aria-hidden="true"><span><Database />Source</span><i /><span><Workflow />Transform</span><i /><span><Check />Validate</span></div>
        <div><h3>Pipeline orchestration</h3><p>Connect dependencies, set retry limits, and inspect each step in a run.</p><a href={docs("SELF_HEALING_PIPELINES")}>Read the pipeline guide <ArrowRight size={14} /></a></div>
      </article>
      <article>
        <div className={styles.featureArt} aria-hidden="true"><span><Sparkles />Copilot</span><i /><span><Braces />SQL draft</span><i /><span><Check />Review</span></div>
        <div><h3>Context-aware AI</h3><p>Ask about a dataset or draft a SQL query using an optional provider configured by your operator.</p><a href={docs("AI_COPILOT_USER_GUIDE")}>Explore Copilot <ArrowRight size={14} /></a></div>
      </article>
      <article>
        <div className={styles.featureArt} aria-hidden="true"><span><Activity />Run events</span><i /><span><FileText />Audit log</span></div>
        <div><h3>Operational observability</h3><p>Review worker health, pipeline outcomes, and workspace audit events in context.</p><a href={repo + "#milestone-7-observability-and-hardening"}>View observability docs <ArrowRight size={14} /></a></div>
      </article>
      <article>
        <div className={styles.featureArt} aria-hidden="true"><span><Layers3 />Versions</span><i /><span><Network />Lineage</span><i /><span><Boxes />Catalog</span></div>
        <div><h3>Catalog & governance</h3><p>Discover assets, trace upstream dependencies, and review the evidence behind trust scores.</p><a href={docs("TRUST_PASSPORT")}>Read about trust passports <ArrowRight size={14} /></a></div>
      </article>
    </div>
  </section>;
}

const audiences = [
  { icon: Code2, title: "Developers", text: "Use FastAPI, DuckDB, and Polars to build and inspect a local data workflow.", href: docs("ARCHITECTURE"), link: "Explore the architecture" },
  { icon: GraduationCap, title: "Students", text: "Follow one file from its original format to a clean table and your first analytical query.", href: docs("STUDENT_BETA_ONBOARDING"), link: "Follow the walkthrough" },
  { icon: Users, title: "Data teams", text: "Organize shared assets, pipeline history, and lineage inside role-scoped workspaces.", href: repo + "#milestone-8-data-catalog-and-lineage", link: "Explore catalog and lineage" },
];
const faqs = [
  ["What can I import?", "Upload CSV, JSON, NDJSON, Parquet, and XLSX files. PyLake inspects the schema and stores the original source in the Bronze layer."],
  ["Can I run PyLake locally?", "Yes. The repository includes Docker Compose and host setup instructions for local development. Choose the setup that fits your environment in the getting-started guide."],
  ["Do I need an AI provider?", "AI features are optional. Ingestion, SQL, lakehouse tables, pipelines, and trust measurements work independently. An operator can enable a provider for Copilot and generated plans."],
  ["How are workspace permissions handled?", "Workspaces use Owner, Admin, Editor, and Viewer roles. The backend checks membership and the required role for data, pipeline, and administrative operations."],
];

export function PublicNav({ home = false }: { home?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }
    function resize() { if (window.innerWidth > 1100) setOpen(false); }
    window.addEventListener("keydown", dismiss);
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("keydown", dismiss); window.removeEventListener("resize", resize); };
  }, [open]);
  const docNav = nav.map(([label, href]) => <a key={href} href={!home && href.startsWith("#") ? "/" + href : href} onClick={() => setOpen(false)}>{label}</a>);
  return <header className={styles.header}><div className={styles.navInner}>
    <Link className={styles.brand} href="/" aria-label="PyLake home"><PyLakeLogo size={33} /></Link>
    <nav className={styles.desktopNav} aria-label="Main navigation">{docNav}</nav>
    <div className={styles.navActions}>
      <a href={repo} className={styles.repoLink} aria-label="PyLake on GitHub"><Github size={17} /></a>
      <button type="button" className={styles.iconButton} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={`Use ${theme === "dark" ? "light" : "dark"} theme`}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
      <Link className={styles.signIn} href="/login">Sign in</Link>
      <Link className={styles.navStart} href="/register">Get started <ArrowRight size={14} /></Link>
      <button ref={trigger} type="button" className={styles.menuToggle} aria-expanded={open} aria-controls="public-menu" aria-label={open ? "Close navigation" : "Open navigation"} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
    </div>
  </div>{open && <nav id="public-menu" className={styles.mobileNav} aria-label="Mobile navigation">{docNav}<a href={repo}>GitHub <ArrowUpRight size={14} /></a><Link href="/login">Sign in</Link></nav>}</header>;
}

export default function PublicLanding() {
  return <div className={styles.site}>
    <a className={styles.skip} href="#main">Skip to content</a><PublicNav home />
    <main id="main" tabIndex={-1}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}><i />Open-source lakehouse</p>
            <h1>The Intelligence<br />Layer for<br /><em>Modern Data</em></h1>
            <p className={styles.heroText}>Bring raw files, SQL, pipelines, and AI-assisted exploration into one versioned data workspace.</p>
            <div className={styles.actions}><Link className={styles.primary} href="/register">Get started <ArrowRight size={16} /></Link><a className={styles.secondary} href="#sql"><Play size={13} /> Explore demo</a></div>
          </div>
          <TerrainExplorer />
        </div>
      </section>
      <div className={styles.stackStrip}><span>Built with</span><strong><Database />DuckDB</strong><strong><Layers3 />Polars</strong><strong><Workflow />FastAPI</strong><strong><Boxes />PostgreSQL</strong></div>
      <section className={styles.desktopCallout}><div><p className={styles.eyebrow}>PyLake Desktop · development preview</p><h2>Bring the workspace to your machine.</h2><p>Explore local CSV and Parquet files, inspect schemas, and run DuckDB SQL in a dedicated Windows app. Public downloads will appear when the release is verified.</p><Link className={styles.secondary} href="/desktop">Explore PyLake Desktop <ArrowRight size={15} /></Link></div><div className={styles.desktopCalloutArt} aria-hidden="true"><span>LOCAL WORKSPACE</span><strong>orders.parquet</strong><code>SELECT * FROM orders</code></div></section>
      <ProductFeatures />
      <section className={styles.solutionSection} id="solutions"><div className={styles.section}>
        <div className={styles.heading}><p className={styles.eyebrow}>Solutions</p><h2>A place for your data work.</h2></div>
        <div className={styles.audiences}>{audiences.map(({ icon: Icon, title, text, href, link }) => <article key={title}><Icon size={25} strokeWidth={1.5} /><h3>{title}</h3><p>{text}</p><a href={href}>{link} <ArrowUpRight size={14} /></a></article>)}</div>
      </div></section>
      <section className={styles.section} id="developers"><div className={styles.openSource}>
        <div className={styles.heading}><p className={styles.eyebrow}><GitBranch size={14} />Open source</p><h2>Look under the hood.</h2><p>Inspect the source, run the stack locally, or contribute improvements. PyLake is available under the MIT license.</p>
          <div className={styles.actions}><a className={styles.secondary} href={repo}><Github size={16} /> View on GitHub</a><a className={styles.inlineLink} href={repo + "/issues"}>Browse issues <ArrowUpRight size={14} /></a></div>
        </div>
        <div className={styles.terminal}><div><Code2 size={15} /> Local development</div><code><b>$</b> git clone https://github.com/gauravtiwarrii/pylake.git</code><code><b>$</b> cd pylake</code><a href={repo + "#local-development"}>Continue with local setup <ArrowRight size={14} /></a></div>
      </div></section>
      <section className={styles.section} id="resources"><div className={styles.resources}>
        <div className={styles.heading}><p className={styles.eyebrow}>Resources</p><h2>Getting started.</h2><p>Start with a workspace or follow a guide to build your first data workflow.</p><a className={styles.inlineLink} href={readme}><BookOpen size={15} /> Browse documentation <ArrowUpRight size={14} /></a></div>
        <div className={styles.resourceLinks}>{[["Set up PyLake", "Local development prerequisites and installation", repo + "#local-development"],["Import your first dataset", "Upload, inspect, and promote a source file",docs("STUDENT_BETA_ONBOARDING")],["Configure Copilot", "Providers, consent, and workspace settings",docs("AI_COPILOT_SETUP")]].map(([title, desc, href]) => <a href={href} key={title}><div><strong>{title}</strong><span>{desc}</span></div><ArrowUpRight size={18} /></a>)}</div>
      </div></section>
      <section className={styles.section}><div className={styles.faq}><div className={styles.heading}><p className={styles.eyebrow}>FAQ</p><h2>Common questions.</h2></div><div>{faqs.map(([q,a]) => <details key={q}><summary>{q}<ChevronDown size={16} /></summary><p>{a}</p></details>)}</div></div></section>
    </main>
    <PublicFooter home />
  </div>;
}

export function PublicFooter({ home = false }: { home?: boolean }) {
  return <footer className={styles.footer}><div><Link href="/" aria-label="PyLake home"><PyLakeLogo size={30} /></Link><span>Open-source lakehouse platform</span></div>
    <nav aria-label="Footer navigation"><a href={home ? "#product" : "/#product"}>Product</a><Link href="/desktop">Download</Link><Link href="/docs">Documentation</Link><a href={repo}>GitHub</a><a href={repo + "/blob/main/LICENSE"}>MIT license</a><Link href="/login">Sign in</Link></nav>
  </footer>;
}
