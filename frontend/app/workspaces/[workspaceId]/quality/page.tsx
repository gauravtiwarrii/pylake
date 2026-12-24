"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ListChecks, Search } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { AutopilotLink } from "@/components/autopilot/AutopilotLink";
import { TrustPassport } from "@/components/trust/TrustPassport";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/feedback";

type Asset = { asset_id: string; name: string; asset_type: string; overall_score: number | null; computed_at: string | null };
type Summary = { items: Asset[]; total: number };
type PageProps = { params: Promise<{ workspaceId: string }>; searchParams: Promise<{ asset_id?: string }> };
const pageSize = 20;
const kind = (asset: Asset) => asset.asset_type === "TABLE" ? "Table" : "Source file";

export default function QualityPage({ params, searchParams }: PageProps) {
  const { workspaceId } = use(params), { asset_id: requested } = use(searchParams);
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [revision, refresh] = useState(0);
  const base = `/api/v1/workspaces/${workspaceId}`;
  const assetId = requested ?? summary?.items[0]?.asset_id;
  const selected = summary?.items.find((asset) => asset.asset_id === assetId);
  useAIPageContext({ page_type: "quality", catalog_asset_id: assetId });

  useEffect(() => {
    if (!user) return;
    let live = true;
    void api<{ role: string; user_id: string }[]>(base + "/members").then((response) => {
      if (live) setCanEdit(["OWNER", "ADMIN", "EDITOR"].includes(response.data?.find((member) => member.user_id === user.id)?.role || ""));
    });
    return () => { live = false; };
  }, [base, user]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    const timer = window.setTimeout(() => {
      setError("");
      const query = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize), search });
      void api<Summary>(base + "/trust/summary?" + query).then((response) => {
        if (!live) return;
        setSummary(response.data ?? null);
        setError(response.error || "");
      });
    }, 120);
    return () => { live = false; window.clearTimeout(timer); };
  }, [base, user, page, search, revision]);

  return <main className="page">
    <PageHeader title="Data quality" description="Measured trust, rule results and freshness for every asset in the catalog."
      actions={assetId && <AutopilotLink workspaceId={workspaceId} label="Plan quality checks" objective="Propose quality checks using this asset and its profile." context={{ catalog_asset_id: assetId }} />} />
    <div className="browse">
      <section className="card browse-list" aria-label="Asset health">
        <div className="browse-filter"><div className="search"><Search size={14} aria-hidden /><input className="input" type="search" aria-label="Find quality assets" placeholder="Find an asset" value={search} onChange={(event) => { setPage(0); setSearch(event.target.value); }} /></div></div>
        {error ? <ErrorState message={error} onRetry={() => refresh((value) => value + 1)} />
          : !summary ? <SkeletonRows label="Loading quality scores" />
          : !summary.items.length ? <EmptyState icon={ListChecks} title={search ? "No matching assets" : "Nothing to measure yet"}>{search ? "Try another asset name." : <Link className="link" href={`/workspaces/${workspaceId}/data?upload=1`}>Upload a dataset to start measuring.</Link>}</EmptyState>
          : <><div className="browse-items list">{summary.items.map((asset) => <Link key={asset.asset_id} href={`/workspaces/${workspaceId}/quality?asset_id=${asset.asset_id}`} scroll={false} aria-current={assetId === asset.asset_id ? "true" : undefined} className="row">
            <span><strong>{asset.name}</strong><small>{kind(asset)}, {asset.computed_at ? formatDate(asset.computed_at) : "not measured"}</small></span>
            <span style={{ flex: "none", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{asset.overall_score === null ? "–" : Math.round(asset.overall_score)}</span></Link>)}</div>
            {summary.total > pageSize && <div className="pager"><span>{page * pageSize + 1}–{Math.min((page + 1) * pageSize, summary.total)} of {summary.total}</span><span className="toolbar" style={{ gap: 4 }}>
              <button type="button" className="btn btn-icon btn-sm" disabled={page === 0} aria-label="Previous assets" onClick={() => setPage(page - 1)}><ChevronLeft size={14} aria-hidden /></button>
              <button type="button" className="btn btn-icon btn-sm" disabled={(page + 1) * pageSize >= summary.total} aria-label="Next assets" onClick={() => setPage(page + 1)}><ChevronRight size={14} aria-hidden /></button></span></div>}</>}
      </section>
      {assetId && <div className="detail">
        <h2 className="detail-title">{selected?.name ?? "Selected asset"}{selected && <span className="badge">{kind(selected)}</span>}</h2>
        <TrustPassport key={workspaceId + assetId} workspaceId={workspaceId} assetId={assetId} canEdit={canEdit} onComputed={() => refresh((value) => value + 1)} />
      </div>}
    </div>
  </main>;
}
