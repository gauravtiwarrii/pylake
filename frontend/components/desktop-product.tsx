"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Check, CircleHelp, Cloud, Code2, Database, Download, FileSpreadsheet, HardDrive, Layers3, MonitorDown, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import type { DesktopInstaller, DesktopReleaseFeed } from "@/lib/desktop-releases";
import styles from "./desktop-product.module.css";

type Feature = { name: string; detail: string; status: "Available in preview" | "Planned"; icon: typeof Database };
const features: Feature[] = [
  { name: "Local workspaces", detail: "Create and reopen workspaces saved on your computer.", status: "Available in preview", icon: HardDrive },
  { name: "CSV and Parquet import", detail: "Import local files with a native file picker.", status: "Available in preview", icon: FileSpreadsheet },
  { name: "Data Explorer", detail: "Inspect dataset schema and a bounded preview.", status: "Available in preview", icon: Database },
  { name: "DuckDB SQL Studio", detail: "Run read-only SQL against imported datasets and export bounded results.", status: "Available in preview", icon: Code2 },
  { name: "Bronze / Silver / Gold", detail: "Build a local versioned lakehouse workflow.", status: "Planned", icon: Layers3 },
  { name: "Visual Pipeline Studio", detail: "Design, execute, and monitor data pipelines.", status: "Planned", icon: Workflow },
  { name: "Python Notebook Studio", detail: "Work in isolated notebook sessions.", status: "Planned", icon: Code2 },
  { name: "Data Quality Studio", detail: "Define checks and inspect quality evidence.", status: "Planned", icon: ShieldCheck },
  { name: "AI Copilot", detail: "Optional local and cloud assistance.", status: "Planned", icon: Sparkles },
  { name: "Database connections", detail: "Connect local and cloud sources.", status: "Planned", icon: Database },
  { name: "Academy and Arena", detail: "Learning and engineering challenges inside Desktop.", status: "Planned", icon: MonitorDown },
  { name: "Cloud synchronization", detail: "Optional cross-device workspace sync.", status: "Planned", icon: Cloud },
];

const comparison = [
  ["Offline functionality", "Local core in preview", "Requires network"],
  ["Local data storage", "Yes", "Cloud workspace storage"],
  ["Cloud collaboration", "Planned", "Available in web workspaces"],
  ["SQL execution", "Local DuckDB", "Workspace SQL"],
  ["Data lakehouse", "Planned", "Available"],
  ["Pipelines", "Planned", "Available"],
  ["AI Copilot", "Planned", "Optional provider"],
  ["Academy", "Planned", "Available on web"],
  ["Engineering Arena", "Planned", "Available on web"],
  ["Synchronization", "Planned", "Native cloud storage"],
  ["Installation", "Windows installer", "Browser"],
];

const installSteps = [
  ["01", "Download", "Choose the Windows installer from a verified public release below."],
  ["02", "Open", "Open the downloaded installer. Keep Windows security protections enabled."],
  ["03", "Install", "Follow the installer prompts and check its publisher and checksum."],
  ["04", "Launch", "Open PyLake Desktop from the Start menu."],
  ["05", "Create", "Create your first local workspace."],
  ["06", "Explore", "Import a CSV or Parquet file, inspect it, and run a read-only SQL query."],
];

export function detectPlatform(userAgent: string): "windows" | "mac" | "linux" | "other" {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS/i.test(userAgent)) return "mac";
  if (/Linux/i.test(userAgent)) return "linux";
  return "other";
}

function subscribePlatform() {
  return () => {};
}

function getClientPlatform(): ReturnType<typeof detectPlatform> | null {
  return detectPlatform(navigator.userAgent);
}

function getServerPlatform(): ReturnType<typeof detectPlatform> | null {
  return null;
}

function formatBytes(bytes: number) { return `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
function formatDate(value: string) { return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }

export function DesktopProduct({ feed }: { feed: DesktopReleaseFeed }) {
  const platform = useSyncExternalStore(subscribePlatform, getClientPlatform, getServerPlatform);
  const [featureFilter, setFeatureFilter] = useState<"all" | "available" | "planned">("all");
  const [selectedKey, setSelectedKey] = useState("");
  const latest = feed.installers[0];
  const current = latest ? feed.installers.filter((item) => item.version === latest.version) : [];
  const recommended = current.find((item) => item.architecture === "x64" && item.installer_type === "exe") ?? current[0];
  const selected = current.find((item) => `${item.architecture}:${item.installer_type}` === selectedKey) ?? recommended;
  const visibleFeatures = useMemo(() => features.filter((item) => featureFilter === "all" || (featureFilter === "available" ? item.status === "Available in preview" : item.status === "Planned")), [featureFilter]);
  const previous = feed.installers.filter((item) => item.version !== latest?.version);

  return <div className={styles.page}>
    <section className={styles.hero} aria-labelledby="desktop-title">
      <div className={styles.heroCopy}><p className={styles.eyebrow}><span />PyLake Desktop / Windows preview</p><h1 id="desktop-title">Your Data Engineering Workspace. <em>On Your Desktop.</em></h1><p className={styles.intro}>Build pipelines, explore datasets, execute SQL, and manage your lakehouse directly from your computer with PyLake Desktop.</p><p className={styles.truth}>The current desktop preview supports local datasets and SQL. Pipelines and lakehouse workflows are planned for later releases.</p><div className={styles.actions}><a className={styles.primary} href="#downloads"><Download size={17} />Download for Windows</a><a className={styles.secondary} href="#installation">View Installation Guide <ArrowRight size={16} /></a></div><div className={styles.releasePill}><span className={styles.pulse} />{latest ? `${latest.release_channel} · v${latest.version} public release` : "Development preview · no public installer yet"}</div></div>
      <div className={styles.heroArt} role="img" aria-label="Abstract PyLake data flow illustration, not an application screenshot"><div className={styles.artTop}><span>PYLAKE / LOCAL</span><span>01 — 03</span></div><div className={styles.artFlow}><div><span>01</span><strong>Source</strong><small>CSV / Parquet</small></div><i /><div><span>02</span><strong>Explore</strong><small>Schema / Preview</small></div><i /><div><span>03</span><strong>Query</strong><small>DuckDB SQL</small></div></div><div className={styles.artBottom}><span>WORK ON YOUR DATA</span><span>WITHOUT A SERVER</span></div></div>
    </section>

    <section className={styles.releaseStrip} aria-label="Release information"><div><span>Latest public version</span><strong>{latest ? `v${latest.version}` : "Not published"}</strong></div><div><span>Operating system</span><strong>{latest ? "Windows" : "Windows target · provisional"}</strong></div><div><span>Architecture</span><strong>{latest ? [...new Set(current.map((item) => item.architecture))].join(" / ") : "x64 candidate"}</strong></div><div><span>Installer size</span><strong>{selected ? formatBytes(selected.file_size) : "Not published"}</strong></div><div><span>Release date / channel</span><strong>{latest ? `${formatDate(latest.published_at)} · ${latest.release_channel}` : "Pending public release"}</strong></div></section>

    <section className={styles.section} id="downloads"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>01 / Download</p><h2>Choose your Windows installer.</h2><p>A public installer appears here only after a GitHub release provides a real artifact and SHA-256 digest.</p></div><span className={styles.sectionIndex}>WINDOWS / 64 BIT</span></div>
      {platform && <p className={styles.detected} role="status">{platform === "windows" ? "Windows detected. The x64 EXE is recommended when available; choose MSI manually if you prefer." : `${platform === "other" ? "Your operating system was not identified" : `${platform[0].toUpperCase()}${platform.slice(1)} detected`}. Windows is the only desktop target at present.`}</p>}
      {latest ? <div className={styles.downloadLayout}><div className={styles.installerList} role="group" aria-label="Available Windows installers">{current.map((item) => { const key = `${item.architecture}:${item.installer_type}`; return <button type="button" key={key} className={selected === item ? styles.installerActive : ""} aria-pressed={selected === item} onClick={() => setSelectedKey(key)}><span className={styles.installerIcon}><ArrowDownToLine size={20} /></span><span><strong>{item.installer_type.toUpperCase()} installer · {item.architecture}</strong><small>{item.installer_type === "exe" ? "Guided setup" : "Windows Installer package"} · {formatBytes(item.file_size)}</small></span>{selected === item && <Check size={18} />}</button>; })}</div>{selected && <div className={styles.downloadCard}><p className={styles.eyebrow}>Verified release artifact</p><h3>PyLake Desktop v{selected.version}</h3><dl><div><dt>Format</dt><dd>{selected.installer_type.toUpperCase()}</dd></div><div><dt>Architecture</dt><dd>{selected.architecture}</dd></div><div><dt>Size</dt><dd>{formatBytes(selected.file_size)}</dd></div><div><dt>Published</dt><dd>{formatDate(selected.published_at)}</dd></div><div><dt>Channel</dt><dd>{selected.release_channel}</dd></div><div><dt>Digital signature</dt><dd>{selected.signature_status}</dd></div></dl><div className={styles.checksum}><span>SHA-256</span><code>{selected.sha256}</code></div><a className={styles.primary} href={selected.download_url} rel="noopener noreferrer"><Download size={17} />Download {selected.installer_type.toUpperCase()} <ArrowUpRight size={15} /></a></div>}</div> : <div className={styles.previewState}><div className={styles.previewMark}><MonitorDown size={28} /></div><div><p className={styles.eyebrow}>Development preview</p><h3>Public downloads are coming soon.</h3><p>Windows x64 MSI and EXE candidates passed automated packaging and installer lifecycle checks. Clean-machine, offline UI acceptance and public release verification are still pending. No installer has been published to GitHub Releases.</p><a href="https://github.com/gauravtiwarrii/pylake/releases" rel="noopener noreferrer">Watch GitHub Releases <ArrowUpRight size={15} /></a></div></div>}
    </section>

    <section className={styles.section} id="features"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>02 / Capabilities</p><h2>Start local. Build toward more.</h2><p>Explore what the current desktop preview implements and what remains on the roadmap.</p></div><div className={styles.filter} role="group" aria-label="Filter features">{([ ["all", "All"], ["available", "In preview"], ["planned", "Planned"] ] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={featureFilter === key} onClick={() => setFeatureFilter(key)}>{label}</button>)}</div></div><div className={styles.featureGrid}>{visibleFeatures.map(({ name, detail, status, icon: Icon }) => <article key={name}><div className={styles.featureTop}><Icon size={22} strokeWidth={1.6} /><span className={status === "Available in preview" ? styles.available : styles.planned}>{status}</span></div><h3>{name}</h3><p>{detail}</p></article>)}</div></section>

    <section className={styles.section} id="installation"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>03 / Install</p><h2>From installer to first query.</h2><p>Follow these steps once a public Windows release is available.</p></div></div><ol className={styles.steps}>{installSteps.map(([number, title, detail]) => <li key={number}><span>{number}</span><div><h3>{title}</h3><p>{detail}</p></div></li>)}</ol><div className={styles.infoBox}><CircleHelp size={20} /><p><strong>Runtime and connectivity.</strong> The app bundles its Python sidecar; a separate Python, Node.js, or Docker installation is not part of the intended user setup. WebView2 is required by the Windows shell. The installer’s behavior when WebView2 is absent and the complete disconnected installation and UI journey still need clean-machine testing. Cloud features, when introduced, will require internet access.</p></div></section>

    <section className={styles.section} id="requirements"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>04 / System requirements</p><h2>What the preview targets.</h2><p>These are provisional planning targets, not measured minimum specifications.</p></div></div><div className={styles.requirements}><div><span>Operating system</span><strong>Windows 10 / 11</strong><small>Compatibility on clean installations pending</small></div><div><span>Processor</span><strong>x64</strong><small>ARM64 build unavailable</small></div><div><span>Memory</span><strong>8 GB suggested · 16 GB recommended</strong><small>Performance floor unverified</small></div><div><span>Free storage</span><strong>1 GB suggested · 2 GB recommended</strong><small>Depends on imported datasets; unverified</small></div><div><span>WebView2</span><strong>Required</strong><small>Automatic prerequisite handling unverified</small></div><div><span>Internet</span><strong>Cloud features only, when available</strong><small>Offline install and use acceptance pending</small></div></div></section>

    <section className={styles.section} id="compare"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>05 / Compare</p><h2>Two places to work with PyLake.</h2><p>Desktop is an early local preview. Cloud capabilities below describe the existing web application.</p></div></div><div className={styles.tableWrap}><table><thead><tr><th scope="col">Capability</th><th scope="col">Desktop preview</th><th scope="col">PyLake Cloud</th></tr></thead><tbody>{comparison.map(([name, desktop, cloud]) => <tr key={name}><th scope="row">{name}</th><td>{desktop}</td><td>{cloud}</td></tr>)}</tbody></table></div><div className={styles.actions}><a className={styles.primary} href="#downloads">Download Desktop <ArrowRight size={15} /></a><Link className={styles.secondary} href="/workspaces">Launch PyLake Cloud <ArrowUpRight size={15} /></Link></div></section>

    <section className={styles.section} id="releases"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>06 / Release center</p><h2>A clear record of every build.</h2><p>Stable, beta, and development preview installers appear only when publicly released with checksums.</p></div><a className={styles.textLink} href="https://github.com/gauravtiwarrii/pylake/releases" rel="noopener noreferrer">GitHub Releases <ArrowUpRight size={15} /></a></div>{latest ? <div className={styles.releaseHistory}><article><span>{latest.release_channel}</span><h3>v{latest.version}</h3><p>{formatDate(latest.published_at)} · {current.length} Windows installer{current.length === 1 ? "" : "s"}</p>{latest.release_notes && <details><summary>Release notes</summary><pre>{latest.release_notes}</pre></details>}<a href={latest.release_url}>Open release <ArrowUpRight size={14} /></a></article>{[...new Set(previous.map((item) => item.version))].map((version) => { const item = previous.find((release) => release.version === version)!; return <article key={version}><span>{item.release_channel}</span><h3>v{version}</h3><p>{formatDate(item.published_at)}</p><a href={item.release_url}>Previous version <ArrowUpRight size={14} /></a></article>; })}</div> : <div className={styles.releaseEmpty}><strong>No public Desktop release yet.</strong><p>{feed.source_status === "unavailable" ? "The release service is temporarily unavailable. Check GitHub Releases for current information." : "The release center will populate automatically when a verified Desktop release is published."}</p></div>}<div className={styles.supportGrid}><div><h3>Known issues</h3><p>Clean-machine offline installation, complete UI flows, and WebView2 prerequisite handling still require acceptance testing.</p></div><div><h3>Verify a download</h3><p>Compare the SHA-256 above with PowerShell output from <code>Get-FileHash -Algorithm SHA256</code> for your downloaded file.</p></div><div><h3>Installation help</h3><p>Keep Windows security enabled. If installation is blocked or the app does not start, capture the exact error and check the release notes.</p></div></div></section>
  </div>;
}
