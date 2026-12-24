import Link from "next/link";
import { LayerGlyph } from "@/components/ui/page-header";
import { formatBytes } from "@/lib/format";
import s from "./workspace.module.css";

export type Layer = "BRONZE" | "SILVER" | "GOLD";
const strata: { layer: Layer; name: string; purpose: string; empty: string }[] = [
  { layer: "GOLD", name: "Gold", purpose: "Ready for analysis", empty: "Promote a Silver table when it is ready to share." },
  { layer: "SILVER", name: "Silver", purpose: "Cleaned and typed", empty: "Clean a Bronze table to publish it here." },
  { layer: "BRONZE", name: "Bronze", purpose: "Raw, as received", empty: "Uploaded files land here untouched." },
];

/** The waterline between two layers. The first path hides the seam, the second draws it. */
export function Wave({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 600 14" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 14V7c50 0 50-6 100-6s50 6 100 6 50-6 100-6 50 6 100 6 50-6 100-6 50 6 100 6v7Z" fill="currentColor" />
    <path d="M0 7c50 0 50-6 100-6s50 6 100 6 50-6 100-6 50 6 100 6 50-6 100-6 50 6 100 6" fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke" />
  </svg>;
}

/** The lakehouse in cross-section. Depth is meaning: raw data at the bed, finished data at the surface. */
export function DepthProfile({ tables, usage, base }: {
  tables: { id: string; name: string; current_layer: Layer }[];
  usage?: Partial<Record<Layer, { bytes: number; objects: number }>>;
  base: string;
}) {
  return <div className={s.depth}>{strata.map(({ layer, name, purpose, empty }, index) => {
    const own = tables.filter((table) => table.current_layer === layer);
    return <section key={layer} className={s.stratum} data-layer={layer} aria-label={`${name} layer`}>
      {index > 0 && <Wave className={s.wave} />}
      <div className="toolbar" style={{ gap: 12, flexWrap: "nowrap" }}><LayerGlyph layer={layer} /><div><h3><Link href={`${base}/lakehouse?layer=${layer}`}>{name}</Link></h3><p>{purpose}</p></div></div>
      <div className={s.tables}>
        {own.slice(0, 6).map((table) => <Link key={table.id} href={`${base}/lakehouse?table=${table.id}`}>{table.name}</Link>)}
        {own.length > 6 && <Link href={`${base}/lakehouse?layer=${layer}`}>{own.length - 6} more</Link>}
        {!own.length && <span>{empty}</span>}
      </div>
      <dl><div><dt>Tables</dt><dd>{own.length.toLocaleString()}</dd></div><div><dt>Stored</dt><dd>{usage ? formatBytes(usage[layer]?.bytes ?? 0) : "–"}</dd></div></dl>
    </section>;
  })}</div>;
}
