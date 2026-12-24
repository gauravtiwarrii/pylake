"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Layers3, RefreshCw, Search, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, plural, timeAgo } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { AutopilotLink } from "@/components/autopilot/AutopilotLink";
import { TableDetail, type LakeTab } from "@/components/lakehouse/table-detail";
import { layerName, type LakeTable, type Layer, type StorageUsage } from "@/components/lakehouse/types";
import s from "@/components/lakehouse/lakehouse.module.css";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { LayerGlyph, PageHeader } from "@/components/ui/page-header";
import { Wave } from "@/components/workspace/depth-profile";

const order: Layer[] = ["GOLD", "SILVER", "BRONZE"];
const emptyText: Record<Layer, string> = { GOLD: "Promote a Silver table when it is ready to share.", SILVER: "Clean a Bronze table to publish it here.", BRONZE: "Uploaded files land here untouched." };
const first = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;

export default function LakehousePage({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<{ layer?: string | string[]; table?: string | string[] }> }) {
  const { workspaceId } = use(params);
  const query = use(searchParams);
  const router = useRouter();
  const { user } = useAuth();
  const [tables, setTables] = useState<LakeTable[] | null>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [role, setRole] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<LakeTab>("overview");
  const [error, setError] = useState("");
  const base = `/api/v1/workspaces/${workspaceId}`;
  const here = `/workspaces/${workspaceId}/lakehouse`;
  const only = order.find((layer) => layer === first(query.layer)?.toUpperCase());
  const visible = useMemo(() => (tables ?? []).filter((table) => (!only || table.current_layer === only) && table.name.toLowerCase().includes(search.trim().toLowerCase())), [tables, only, search]);
  const wanted = first(query.table);
  const selected = tables?.find((table) => table.id === wanted) ?? (wanted ? undefined : order.flatMap((layer) => visible.filter((table) => table.current_layer === layer))[0]);
  const canWrite = ["OWNER", "ADMIN", "EDITOR"].includes(role);
  useAIPageContext({ page_type: tab === "quality" || tab === "lineage" ? tab : "lakehouse", table_id: selected?.id, active_view: tab });

  const load = useCallback(async () => {
    const [found, stored] = await Promise.all([api<LakeTable[]>(`${base}/lakehouse/tables`), api<StorageUsage>(`${base}/lakehouse/storage/usage`)]);
    setError(found.error ?? "");
    if (found.data) setTables(found.data);
    if (stored.data) setUsage(stored.data);
  }, [base]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void load(), 0);
    let live = true;
    void api<{ user_id: string; role: string }[]>(`${base}/members`).then((result) => { if (live) setRole(result.data?.find((member) => member.user_id === user.id)?.role ?? ""); });
    return () => { live = false; window.clearTimeout(timer); };
  }, [load, user, base]);

  const go = (change: { layer?: Layer; table?: string }) => {
    const next = new URLSearchParams();
    if (change.layer) next.set("layer", change.layer);
    if (change.table) next.set("table", change.table);
    router.push(next.size ? `${here}?${next}` : here, { scroll: false });
  };

  return <main className="page">
    <PageHeader title="Lakehouse" description={usage && tables ? `${plural(tables.length, "table")}, ${formatBytes(usage.total_bytes)} in ${plural(usage.total_objects, "stored object")}. Every change writes a new version.` : "Tables rise from raw Bronze to analysis-ready Gold. Every change writes a new version."}
      actions={<><button type="button" className="btn btn-icon" aria-label="Refresh lakehouse" title="Refresh" onClick={() => void load()}><RefreshCw size={15} aria-hidden /></button>
        <AutopilotLink workspaceId={workspaceId} label="Plan a medallion workflow" objective="Plan Silver and Gold outputs for the selected table. Ask me which metrics to calculate." context={{ table_id: selected?.id }} /></>} />
    {error && !tables ? <div className="card"><ErrorState title="The lakehouse did not load" message={error} onRetry={() => void load()} /></div>
      : tables && !tables.length ? <div className="card"><EmptyState icon={Layers3} title="No tables yet" action={<Link className="btn btn-primary" href={`/workspaces/${workspaceId}/data?upload=1`}><Upload size={14} aria-hidden />Upload dataset</Link>}>Upload a dataset and it becomes your first Bronze table. From there you can clean it into Silver and publish it as Gold.</EmptyState></div>
      : <div className="browse">
        <nav className="card browse-list" aria-label="Lakehouse tables">
          <div className="browse-filter"><div className="search"><Search size={14} aria-hidden /><input className="input" type="search" aria-label="Search tables" placeholder="Search tables" value={search} onChange={(event) => setSearch(event.target.value)} /></div></div>
          {!tables ? <SkeletonRows rows={6} label="Loading tables" /> : <div className="browse-items">{order.filter((layer) => !only || layer === only).map((layer) => {
            const own = visible.filter((table) => table.current_layer === layer);
            return <section key={layer} className={s.section} data-layer={layer} aria-label={`${layerName[layer]} tables`}>
              <Wave />
              <button type="button" className={s.head} aria-pressed={only === layer} title={only === layer ? "Show every layer" : `Show only ${layerName[layer]}`} onClick={() => go({ layer: only === layer ? undefined : layer, table: wanted })}><LayerGlyph layer={layer} /><strong>{layerName[layer]}</strong><span>{plural(own.length, "table")}{usage?.by_layer?.[layer] ? `, ${formatBytes(usage.by_layer[layer].bytes)}` : ""}</span></button>
              {own.length ? <ul>{own.map((table) => <li key={table.id}><button type="button" aria-pressed={table.id === selected?.id} onClick={() => { setTab("overview"); go({ layer: only, table: table.id }); }}><code>{table.name}</code><small>{timeAgo(table.updated_at)}</small></button></li>)}</ul>
                : <p className={s.none}>{search ? "No matching tables." : emptyText[layer]}</p>}
            </section>;
          })}</div>}
          {only && <div className="pager"><span>Showing {layerName[only]} only</span><button type="button" className="btn btn-sm" onClick={() => go({ table: wanted })}>Show all layers</button></div>}
        </nav>
        <section className="detail" aria-label="Table detail">{selected ? <TableDetail key={selected.id} workspaceId={workspaceId} table={selected} canWrite={canWrite} tab={tab} onTab={setTab} onChanged={load} />
          : <div className="card">{!tables ? <SkeletonRows rows={8} label="Loading table" /> : <EmptyState icon={Layers3} title={wanted ? "This table is not available" : "Select a table"}>{wanted ? "It may have been removed, or you may not have access to it." : "Choose a table to see its versions, columns, quality and lineage."}</EmptyState>}</div>}</section>
      </div>}
  </main>;
}
