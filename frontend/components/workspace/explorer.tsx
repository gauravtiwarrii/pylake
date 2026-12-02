import Link from "next/link";
import { ArrowUpRight, Database, FolderSearch, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./workspace.module.css";

export function ExplorerHeader({ title, description, icon: Icon, children }: { title: string; description: string; icon: LucideIcon; children?: ReactNode }) {
  return <header className={styles.heading}>
    <div className={styles.headingText}><span className={styles.mark}><Icon size={20} strokeWidth={1.5} /></span><div><h1>{title}</h1><p>{description}</p></div></div>
    {children && <div className={styles.actions}>{children}</div>}
  </header>;
}

export function InspectorEmpty({ title, children }: { title: string; children: ReactNode }) {
  return <div className={styles.empty}>
    <div className={styles.emptyIcon}><FolderSearch size={25} strokeWidth={1.25} /></div>
    <h2>{title}</h2><p>{children}</p>
  </div>;
}

export function PanelTitle({ title, href, linkText }: { title: string; href?: string; linkText?: string }) {
  return <div className={styles.panelTitle}><h2>{title}</h2>{href && <Link href={href}>{linkText || "Explore"} <ArrowUpRight size={13} /></Link>}</div>;
}

export type Layer = "BRONZE" | "SILVER" | "GOLD";
const layers: { layer: Layer; name: string; purpose: string }[] = [
  { layer: "BRONZE", name: "Bronze", purpose: "Source records" },
  { layer: "SILVER", name: "Silver", purpose: "Refined tables" },
  { layer: "GOLD", name: "Gold", purpose: "Analytics outputs" },
];

export function LayerGlyph({ layer }: { layer: Layer }) {
  const level = layers.findIndex(item => item.layer === layer);
  return <svg viewBox="0 0 80 58" aria-hidden="true" fill="none" className={styles.glyph} style={{color: `var(--layer-${layer.toLowerCase()})`}}>
    {[2, 1, 0].map(index => <g key={index} transform={`translate(0 ${index * 8})`} opacity={level === 2-index ? 1 : .45}>
      <path d="M5 23 40 5l35 18-35 18z" stroke="currentColor" fill="var(--surface)" />
      {level === 2-index && <><path d="M5 23 40 5l35 18-35 18z" fill="currentColor" opacity=".2" /><path d="m19 23 21-11 21 11-21 11zM40 5v36m-35-18h70" opacity=".32" stroke="currentColor" /></>}
    </g>)}
  </svg>;
}

export function LayerMap({ counts, usage, selected, onSelect, base }: { counts: Partial<Record<Layer, number>>; usage?: Partial<Record<Layer, {bytes: number; objects: number}>>; selected?: Layer | ""; onSelect?: (layer: Layer) => void; base?: string }) {
  return <div className={styles.layerMap}>{layers.map(({ layer, name, purpose }) => {
    const content = <><LayerGlyph layer={layer} /><span><strong>{name}</strong><small>{purpose}</small></span><span className={styles.layerNumber}>{counts[layer]?.toLocaleString() ?? "—"}<small>{counts[layer] === 1 ? "table" : "tables"}{usage && ` · ${formatBytes(usage[layer]?.bytes ?? 0)}`}</small></span></>;
    return onSelect ? <button key={layer} type="button" aria-pressed={selected === layer} onClick={() => onSelect(layer)}>{content}</button> : <Link key={layer} href={`${base}/lakehouse?layer=${layer}`}>{content}</Link>;
  })}</div>;
}

export function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes, unit = 0;
  while (value >= 1024 && unit < units.length-1) { value /= 1024; unit++; }
  return `${value.toLocaleString(undefined,{maximumFractionDigits:1})} ${units[unit]}`;
}

export function ResourceLink({ href, children }: { href:string; children:ReactNode }) {
  return <Link className={styles.resourceLink} href={href}><Database size={14}/>{children}<ArrowUpRight size={13}/></Link>;
}
