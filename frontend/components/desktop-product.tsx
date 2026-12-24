"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { ArrowRight, ArrowUpRight, Check, Circle, Copy, Download, MonitorDown, TriangleAlert } from "lucide-react";
import { copyText } from "@/components/ui/toast";
import { Badge, Notice } from "@/components/ui/feedback";
import { formatBytes, formatDate, plural } from "@/lib/format";
import type { DesktopInstaller, DesktopReleaseFeed } from "@/lib/desktop-releases";
import site from "@/components/site/site.module.css";
import s from "./desktop-product.module.css";

const releases = "https://github.com/gauravtiwarrii/pylake/releases";
const today = [
  ["Workspaces on disk", "Create, rename and reopen them. Data and query history stay in your Windows user folder."],
  ["CSV and Parquet import", "Pick a file of up to 100 MB. PyLake keeps its own copy, so your original is never changed."],
  ["Data Explorer", "Read the schema and the first 50 rows of every dataset."],
  ["SQL Studio", "Join and aggregate your files with read-only DuckDB SQL, with tabs and history."],
  ["Export", "Save a result as CSV or Parquet."],
  ["Its own engine", "Python and DuckDB come with the app. It starts them, restarts them after a crash and stops them when you quit."],
];
const later = ["Bronze, silver and gold tables", "Pipelines", "Data quality rules", "AI Copilot", "Notebooks", "Database connections", "Academy and Arena", "Sync with the web app"];
const steps = [
  ["Download the installer", "Choose the EXE for guided setup, or the MSI if you manage software with Windows Installer."],
  ["Check it", "Compare its SHA-256 with the one on this page. The preview is not signed, so Windows will not show a verified publisher."],
  ["Install it", "Open the file and follow the prompts. Leave Windows security switched on."],
  ["Bring in a file", "Open PyLake Desktop from the Start menu, create a workspace and import a CSV or Parquet file."],
];
const requirements = [
  ["System", "Windows 10 or 11, 64-bit Intel or AMD", "Tested on Windows Server 2022. A clean Windows 10 or 11 PC has not been tested yet."],
  ["Memory", "8 GB suggested", "A planning figure. The minimum has not been measured."],
  ["Disk", "1 GB suggested, plus your data", "A planning figure. Imported files are copied into the workspace."],
  ["WebView2", "Included in the installer", "Windows needs it to draw the app. Installing it on a PC without it has not been tested yet."],
  ["Internet", "Not needed", "Import, SQL and export passed with outbound network access blocked."],
];
const comparison = [
  ["Where data lives", "On your computer", "In your workspace on the server"],
  ["Works offline", "Yes", "No"],
  ["SQL", "DuckDB, read-only", "DuckDB, read-only"],
  ["Lakehouse tables and versions", "Planned", "Yes"],
  ["Pipelines and schedules", "Planned", "Yes"],
  ["Data quality rules", "Planned", "Yes"],
  ["AI Copilot", "Planned", "Yes, when an AI provider is set up"],
  ["Working with a team", "Planned", "Yes, with roles"],
  ["Academy and Arena", "Planned", "Yes"],
];
const channels: Record<DesktopInstaller["release_channel"], string> = { stable: "Stable", beta: "Beta", "development-preview": "Preview" };

export function detectPlatform(userAgent: string): "windows" | "mac" | "linux" | "other" {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS/i.test(userAgent)) return "mac";
  if (/Linux/i.test(userAgent)) return "linux";
  return "other";
}
const never = () => () => {};

function Screen({ name, alt, first }: { name: "explorer" | "sql"; alt: string; first?: boolean }) {
  return <div className={`${site.screen} ${s.screen}`}>{(["dark", "light"] as const).map((theme) => <Image key={theme} data-for={theme} src={`/desktop/${name}-${theme}.webp`} alt={alt} width={2000} height={1250} loading={first ? "eager" : "lazy"} fetchPriority={first && theme === "dark" ? "high" : undefined} sizes="(max-width: 1280px) 94vw, 1200px" />)}</div>;
}

function Installers({ current }: { current: DesktopInstaller[] }) {
  const [chosen, setChosen] = useState("");
  const key = (item: DesktopInstaller) => `${item.architecture}-${item.installer_type}`;
  const recommended = current.find((item) => item.architecture === "x64" && item.installer_type === "exe") ?? current[0];
  const item = current.find((entry) => key(entry) === chosen) ?? recommended;
  return <div className={s.installer}>
    <fieldset className="choices"><legend>Installer</legend>{current.map((entry) => <label key={key(entry)} className="choice"><input type="radio" name="installer" checked={entry === item} onChange={() => setChosen(key(entry))} />{entry.installer_type.toUpperCase()}, {entry.architecture}{entry === recommended && <span className="muted">recommended</span>}</label>)}</fieldset>
    <dl className="dl"><div><dt>Version</dt><dd>{item.version} <Badge tone={item.release_channel === "stable" ? "success" : "warning"}>{channels[item.release_channel]}</Badge></dd></div><div><dt>Published</dt><dd>{formatDate(item.published_at)}</dd></div><div><dt>Size</dt><dd>{formatBytes(item.file_size)}</dd></div><div><dt>Signature</dt><dd>Not verified</dd></div></dl>
    <div className={s.hash}><span>SHA-256</span><code>{item.sha256}</code><button type="button" className="btn btn-sm" onClick={() => void copyText(item.sha256, "Checksum copied")}><Copy size={13} aria-hidden />Copy</button></div>
    <a className="btn btn-primary btn-lg" href={item.download_url} rel="noopener noreferrer"><Download size={16} aria-hidden />Download {item.installer_type.toUpperCase()}</a>
  </div>;
}

export function DesktopProduct({ feed }: { feed: DesktopReleaseFeed }) {
  const platform = useSyncExternalStore(never, () => detectPlatform(navigator.userAgent), () => null);
  const latest = feed.installers[0];
  const current = latest ? feed.installers.filter((item) => item.version === latest.version) : [];
  const versions = [...new Set(feed.installers.map((item) => item.version))].map((version) => feed.installers.find((item) => item.version === version)!);

  return <>
    <section className={s.hero} aria-labelledby="desktop-title">
      <div className={s.intro}><div><h1 id="desktop-title">SQL on the files you already have</h1><p>PyLake Desktop opens CSV and Parquet files on your Windows PC and queries them with DuckDB. There is no account, no upload and no server.</p>
        <div className={site.actions}><a className="btn btn-primary btn-lg" href="#download">{latest ? <><Download size={16} aria-hidden />Download for Windows</> : <>See release status<ArrowRight size={16} aria-hidden /></>}</a><a className="btn btn-lg btn-ghost" href="#included">What is included</a></div></div>
        <p className={s.stage}><Badge tone="warning" icon={TriangleAlert}>Preview</Badge>{latest ? `Version ${latest.version} is a ${channels[latest.release_channel].toLowerCase()} release.` : "Not published yet. The first version is being tested, and there is no stable release."}</p></div>
      <figure className={s.shot}><Screen name="sql" first alt="SQL Studio in PyLake Desktop, joining two imported files and listing revenue by region and customer segment" /><figcaption>The preview’s interface, running on its local engine with sample data.</figcaption></figure>
    </section>

    <section id="download" className={site.section} aria-labelledby="download-title"><div className={site.heading}><h2 id="download-title">{latest ? "Download for Windows" : "Release status"}</h2><p>{latest ? "Each installer comes from a published GitHub release with a checksum you can compare." : "An installer appears here once it is published on GitHub with a checksum. Nothing is offered before that."}</p></div>
      {platform && platform !== "windows" && <div className={s.platform}><Notice>PyLake Desktop runs on Windows only. On this device, <Link className="link" href="/workspaces">use the web app</Link>.</Notice></div>}
      {latest ? <Installers current={current} /> : <div className={s.status}><ul>
        {["Installers for 64-bit Windows build automatically", "Import, SQL, export and restart pass in the installed app, offline", "The engine recovers after a forced crash"].map((text) => <li key={text} data-done><Check size={16} aria-hidden /><span>{text}<span className="sr-status">: done</span></span></li>)}
        {["Install on a clean Windows 10 or 11 PC", "Install where WebView2 is missing", "Publish the release"].map((text) => <li key={text}><Circle size={16} aria-hidden /><span>{text}<span className="sr-status">: still to do</span></span></li>)}</ul>
        <div><MonitorDown size={24} aria-hidden /><h3>No public installer yet</h3><p>{feed.source_status === "unavailable" ? "The release list could not be checked just now. GitHub has the current state." : "Follow the releases on GitHub to hear when the first one is out."}</p><a className="btn" href={releases} rel="noopener noreferrer">GitHub releases<ArrowUpRight size={15} aria-hidden /></a></div></div>}
    </section>

    <section id="included" className={site.section} aria-labelledby="included-title"><div className={site.heading}><h2 id="included-title">What the preview does today</h2><p>It is smaller than the web app on purpose: import, inspect, query, export.</p></div>
      <div className={s.included}><Screen name="explorer" alt="Data Explorer in PyLake Desktop, showing the first rows and the schema of an orders file" />
        <dl>{today.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl></div>
      <div className={s.later}><h3>Planned, with no dates yet</h3><ul>{later.map((item) => <li key={item}>{item}</li>)}</ul></div></section>

    <section id="install" className={`${site.section} ${s.setup}`}><div><h2>Install it</h2><ol>{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol></div>
      <div><h2>What your PC needs</h2><dl>{requirements.map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd><strong>{value}</strong>{note}</dd></div>)}</dl></div></section>

    <section id="compare" className={site.section} aria-labelledby="compare-title"><div className={site.heading}><h2 id="compare-title">Desktop or web?</h2><p>Choose Desktop for private, quick work on local files. Choose the web app for pipelines, versions and teams.</p></div>
      <div className={`table-wrap ${s.compare}`} role="region" aria-label="Desktop and web compared" tabIndex={0}><table className="table"><thead><tr><th scope="col"><span className="sr-status">Capability</span></th><th scope="col">Desktop preview</th><th scope="col">Web app</th></tr></thead><tbody>{comparison.map(([name, desktop, web]) => <tr key={name}><th scope="row">{name}</th><td data-planned={desktop === "Planned" || undefined}>{desktop}</td><td>{web}</td></tr>)}</tbody></table></div>
      <div className={`${site.actions} ${s.compareActions}`}><Link className="btn btn-primary" href="/workspaces">Open the web app<ArrowRight size={15} aria-hidden /></Link><Link className="btn" href="/#sql">Try the demo</Link></div></section>

    <section id="releases" className={`${site.section} ${s.setup} ${s.last}`} data-single={!versions.length || undefined}>{versions.length > 0 && <div><h2>Releases</h2><ul className={s.versions}>{versions.map((item) => { const count = feed.installers.filter((entry) => entry.version === item.version).length; return <li key={item.version}><div><h3>{item.version}</h3><Badge tone={item.release_channel === "stable" ? "success" : "warning"}>{channels[item.release_channel]}</Badge><span>{formatDate(item.published_at)}, {plural(count, "installer")}</span><a className="link" href={item.release_url} rel="noopener noreferrer">Open on GitHub</a></div>{item.release_notes && <details><summary>Release notes</summary><pre>{item.release_notes}</pre></details>}</li>; })}</ul></div>}
      <div><h2>If something goes wrong</h2><dl><div><dt>Check a download</dt><dd>In PowerShell, run <code>Get-FileHash -Algorithm SHA256 file.exe</code> and compare the result.</dd></div><div><dt>The engine does not start</dt><dd>Close the app and open it again. The reason is logged in <code>%LOCALAPPDATA%\me.hellogaurav.pylake.desktop\sidecar.log</code>.</dd></div><div><dt>Report a problem</dt><dd><a className="link" href="https://github.com/gauravtiwarrii/pylake/issues" rel="noopener noreferrer">Open an issue on GitHub</a> with your Windows version and the steps. Leave your data out of it.</dd></div></dl></div></section>
  </>;
}
