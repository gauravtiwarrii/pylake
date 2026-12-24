"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Database, Search, Table2 } from "lucide-react";
import { api } from "@/lib/api";
import { plural } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { AssetDetail, type Asset, type AssetTab } from "@/components/catalog/asset-detail";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";
import { LayerGlyph, PageHeader } from "@/components/ui/page-header";

type Query = { search?: string | string[]; asset?: string | string[] };
const first = (value?: string | string[]) => Array.isArray(value) ? value[0] : value;

export default function CatalogPage({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<Query> }) {
  const { workspaceId } = use(params);
  const query = use(searchParams);
  const router = useRouter();
  const { user } = useAuth();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [total, setTotal] = useState(0);
  const [linked, setLinked] = useState<Asset | null>(null);
  const [search, setSearch] = useState(first(query.search) ?? "");
  const [layer, setLayer] = useState("");
  const [kind, setKind] = useState("");
  const [tab, setTab] = useState<AssetTab>("columns");
  const [role, setRole] = useState("");
  const [error, setError] = useState("");
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const base = `/api/v1/workspaces/${workspaceId}`;
  const wanted = first(query.asset);
  const selected = wanted ? assets?.find((asset) => asset.id === wanted) ?? (linked?.id === wanted ? linked : undefined) : assets?.[0];
  const canEdit = ["OWNER", "ADMIN", "EDITOR"].includes(role);
  useAIPageContext({ page_type: "catalog", catalog_asset_id: selected?.id, active_view: selected ? "asset" : "catalog" });

  const load = useCallback(async () => {
    const filters = new URLSearchParams({ page: "1", page_size: "100" });
    if (search) filters.set("search", search);
    if (layer) filters.set("layer", layer);
    if (kind) filters.set("asset_type", kind);
    const [found, trust] = await Promise.all([api<{ items: Asset[]; total: number }>(`${base}/catalog?${filters}`), api<{ items: { asset_id: string; overall_score: number | null }[] }>(`${base}/trust/summary?limit=100`)]);
    setError(found.error ?? "");
    if (found.data) { setAssets(found.data.items); setTotal(found.data.total); }
    if (trust.data) setScores(Object.fromEntries(trust.data.items.map((item) => [item.asset_id, item.overall_score])));
  }, [base, search, layer, kind]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void load(), search ? 160 : 0);
    return () => window.clearTimeout(timer);
  }, [load, user, search]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void api<{ user_id: string; role: string }[]>(`${base}/members`).then((result) => { if (live) setRole(result.data?.find((member) => member.user_id === user.id)?.role ?? ""); });
    return () => { live = false; };
  }, [user, base]);
  useEffect(() => {
    // A linked asset can sit outside the current page or filter, so it is fetched on its own.
    if (!user || !wanted) return;
    let live = true;
    void api<Asset>(`${base}/catalog/${encodeURIComponent(wanted)}`).then((result) => { if (live) setLinked(result.data ?? null); });
    return () => { live = false; };
  }, [user, base, wanted]);

  const filtered = !!(search || layer || kind);
  return <main className="page">
    <PageHeader title="Data Catalog" description="What each file and table contains, what its columns mean, and where the data came from." />
    <div className="browse">
      <section className="card browse-list" aria-label="Catalog assets">
        <div className="browse-filter">
          <div className="search"><Search size={14} aria-hidden /><input className="input" type="search" aria-label="Search catalog assets" placeholder="Search assets" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="toolbar" style={{ gap: 8, flexWrap: "nowrap" }}>
            <select className="input" aria-label="Filter by kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">All kinds</option><option value="DATASET">Source files</option><option value="TABLE">Tables</option></select>
            <select className="input" aria-label="Filter by layer" value={layer} onChange={(event) => setLayer(event.target.value)}><option value="">All layers</option><option value="BRONZE">Bronze</option><option value="SILVER">Silver</option><option value="GOLD">Gold</option></select></div>
        </div>
        {error && !assets ? <ErrorState message={error} onRetry={() => void load()} /> : !assets ? <SkeletonRows rows={6} label="Loading catalog" /> : !assets.length ? <EmptyState icon={BookOpen} title={filtered ? "No assets match" : "The catalog is empty"}
          action={filtered && <button type="button" className="btn" onClick={() => { setSearch(""); setLayer(""); setKind(""); }}>Clear filters</button>}>{filtered ? "Try another name, kind or layer." : "Every uploaded file and lakehouse table is listed here automatically."}</EmptyState>
          : <><div className="browse-items list">{assets.map((asset) => {
            const Icon = asset.asset_type === "TABLE" ? Table2 : Database;
            return <button key={asset.id} type="button" className="row" aria-pressed={asset.id === selected?.id} onClick={() => router.push(`/workspaces/${workspaceId}/catalog?asset=${asset.id}`, { scroll: false })}><Icon size={15} strokeWidth={1.6} aria-hidden />
              <span><strong>{asset.name}</strong><small>{asset.asset_type === "TABLE" ? "Table" : "Source file"}{asset.tags_json.length ? ` · ${asset.tags_json.join(", ")}` : ""}</small></span><LayerGlyph layer={asset.layer} /></button>;
          })}</div><div className="pager"><span role="status">{total > assets.length ? `First ${assets.length} of ${total.toLocaleString()} assets` : plural(total, "asset")}</span></div></>}
      </section>
      <section className="detail" aria-label="Asset detail">{selected ? <AssetDetail key={selected.id} workspaceId={workspaceId} asset={selected} score={scores[selected.id]} canEdit={canEdit} tab={tab} onTab={setTab}
        onSaved={(next) => { setAssets((old) => old && old.map((asset) => asset.id === next.id ? next : asset)); setLinked(next); }} />
        : <div className="card">{!assets || (wanted && !linked) ? <SkeletonRows rows={8} label="Loading asset" /> : <EmptyState icon={BookOpen} title="Nothing selected">Choose an asset to see its columns and lineage.</EmptyState>}</div>}</section>
    </div>
  </main>;
}
