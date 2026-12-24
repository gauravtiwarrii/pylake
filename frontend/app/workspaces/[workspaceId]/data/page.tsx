"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CloudUpload, Database, RefreshCw, Search, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime, plural, timeAgo } from "@/lib/format";
import { useAuth } from "@/components/auth-provider";
import { useAIPageContext } from "@/components/ai-page-context";
import { DatasetDetail, type DetailTab } from "@/components/data/dataset-detail";
import { UploadDialog } from "@/components/data/upload-dialog";
import { fileIcon, type Dataset } from "@/components/data/types";
import { TrustBadge } from "@/components/trust/TrustBadge";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState, ErrorState, Notice, SkeletonRows, StatusBadge } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/components/ui/toast";

type Query = { dataset_id?: string | string[]; upload?: string | string[] };
const pageSize = 25;

export default function DataExplorerPage({ params, searchParams }: { params: Promise<{ workspaceId: string }>; searchParams: Promise<Query> }) {
  const { workspaceId } = use(params);
  const query = use(searchParams);
  const datasetId = Array.isArray(query.dataset_id) ? query.dataset_id[0] : query.dataset_id;
  const router = useRouter();
  const { user } = useAuth();
  const detail = useRef<HTMLElement>(null);
  const [datasets, setDatasets] = useState<Dataset[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState<Dataset | null>(null);
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [tab, setTab] = useState<DetailTab>("preview");
  const [canManage, setCanManage] = useState(false);
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [uploading, setUploading] = useState(false);
  const [dropped, setDropped] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const { confirm, dialog } = useConfirm();
  const base = `/api/v1/workspaces/${workspaceId}`;
  const here = `/workspaces/${workspaceId}/data`;
  const selected = loaded?.id === datasetId ? loaded : null;
  const uploadOpen = canManage && (uploading || !!query.upload);
  const filtered = !!(search || format || status);
  useAIPageContext({ page_type: selected ? "dataset" : "data", dataset_id: selected?.id, active_view: selected ? tab : "list" });

  const load = useCallback(async () => {
    const filters = new URLSearchParams({ page: String(page), page_size: String(pageSize), sort });
    if (search) filters.set("search", search);
    if (format) filters.set("file_format", format);
    if (status) filters.set("ingestion_status", status);
    const result = await api<{ items: Dataset[]; total: number }>(`${base}/datasets?${filters}`);
    setError(result.error ?? "");
    if (result.data) { setDatasets(result.data.items); setTotal(result.data.total ?? result.data.items.length); }
  }, [base, page, search, format, status, sort]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => void load(), search ? 160 : 0);
    return () => window.clearTimeout(timer);
  }, [load, user, search]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    void api<{ user_id: string; role: string }[]>(`${base}/members`).then((result) => {
      if (live) setCanManage(["OWNER", "ADMIN", "EDITOR"].includes(result.data?.find((member) => member.user_id === user.id)?.role ?? ""));
    });
    void Promise.all([
      api<{ items: { asset_id: string; overall_score: number | null }[] }>(`${base}/trust/summary?limit=100`),
      api<{ items: { id: string; dataset_id?: string | null }[] }>(`${base}/catalog?page=1&page_size=100`),
    ]).then(([summary, catalog]) => {
      if (!live || !summary.data || !catalog.data) return;
      const byAsset = new Map(summary.data.items.map((item) => [item.asset_id, item.overall_score]));
      setScores(Object.fromEntries(catalog.data.items.filter((asset) => asset.dataset_id).map((asset) => [asset.dataset_id!, byAsset.get(asset.id) ?? null])));
    });
    return () => { live = false; };
  }, [base, user]);
  useEffect(() => {
    if (!user || !datasetId) return;
    const controller = new AbortController();
    void api<Dataset>(`${base}/datasets/${encodeURIComponent(datasetId)}`, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setLoaded(result.data ?? null);
      setDetailError(result.data ? "" : result.error ?? "This dataset is unavailable.");
      setTab("preview");
    });
    return () => controller.abort();
  }, [datasetId, user, base]);
  useEffect(() => { if (selected) detail.current?.scrollIntoView({ block: "nearest" }); }, [selected]);

  const open = (id: string) => router.push(`${here}?dataset_id=${encodeURIComponent(id)}`, { scroll: false });
  const closeDetail = () => { setDetailError(""); router.push(here, { scroll: false }); };
  const closeUpload = () => { setUploading(false); setDropped(null); if (query.upload) router.replace(here, { scroll: false }); };
  const change = (apply: () => void) => { apply(); setPage(1); };

  async function remove(dataset: Dataset) {
    const ok = await confirm({ title: "Delete this dataset?", body: <>The original file <strong>{dataset.original_filename}</strong> and its stored copy will be removed. Lakehouse tables built from it are listed in Impact.</>, confirmLabel: "Delete dataset", danger: true });
    if (!ok) return;
    const result = await api(`${base}/datasets/${dataset.id}`, { method: "DELETE" });
    if (result.error) { toast(result.error, "danger"); return; }
    toast(`${dataset.original_filename} deleted`);
    setLoaded(null);
    router.replace(here, { scroll: false });
    await load();
  }

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const filters = <>
    <div className="search" style={{ flex: "1 1 200px" }}><Search size={14} aria-hidden /><input className="input" type="search" aria-label="Search datasets" placeholder="Search datasets" value={search} onChange={(event) => change(() => setSearch(event.target.value))} /></div>
    <select className="input" style={{ width: "auto" }} aria-label="Filter by format" value={format} onChange={(event) => change(() => setFormat(event.target.value))}><option value="">All formats</option><option value="csv">CSV</option><option value="json">JSON</option><option value="ndjson">NDJSON</option><option value="parquet">Parquet</option><option value="xlsx">XLSX</option></select>
  </>;
  const pager = total > pageSize && <div className="pager"><span>Page {page} of {pages}</span><span className="toolbar" style={{ gap: 4 }}>
    <button type="button" className="btn btn-icon btn-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} aria-hidden /></button>
    <button type="button" className="btn btn-icon btn-sm" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={14} aria-hidden /></button></span></div>;
  const nothing = <EmptyState icon={filtered ? Search : CloudUpload} title={filtered ? "No datasets match" : "Upload your first dataset"}
    action={filtered ? <button type="button" className="btn" onClick={() => change(() => { setSearch(""); setFormat(""); setStatus(""); })}>Clear filters</button> : canManage && <button type="button" className="btn btn-primary" onClick={() => setUploading(true)}><Upload size={14} aria-hidden />Upload dataset</button>}>
    {filtered ? "Try a different name, format or status." : "CSV, JSON, NDJSON, Parquet or Excel. PyLake detects the schema and keeps the original file."}</EmptyState>;

  return <main className="page"
    onDragOver={(event) => { if (canManage && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={(event) => { setDragging(false); const file = event.dataTransfer.files[0]; if (!canManage || !file) return; event.preventDefault(); setDropped(file); setUploading(true); }}>
    <PageHeader title="Data Explorer" description="Every file uploaded to this workspace, with its schema, contents and measured quality."
      actions={<><button type="button" className="btn btn-icon" aria-label="Refresh datasets" title="Refresh" onClick={() => void load()}><RefreshCw size={15} aria-hidden /></button>
        {canManage && <button type="button" className="btn btn-primary" onClick={() => setUploading(true)}><Upload size={15} aria-hidden />Upload dataset</button>}</>} />
    {dragging && <div style={{ marginBottom: 16 }}><Notice live>Drop the file anywhere on this page to upload it.</Notice></div>}

    {!datasetId ? <section className="card" aria-label="Datasets">
      <div className="toolbar" style={{ padding: 10, borderBottom: "1px solid var(--border)" }}>{filters}
        <select className="input" style={{ width: "auto" }} aria-label="Filter by status" value={status} onChange={(event) => change(() => setStatus(event.target.value))}><option value="">Any status</option><option value="COMPLETED">Ready</option><option value="PROCESSING">Processing</option><option value="FAILED">Failed</option></select>
        <select className="input" style={{ width: "auto" }} aria-label="Sort datasets" value={sort} onChange={(event) => change(() => setSort(event.target.value))}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option><option value="size">Largest first</option></select>
        <span className="section-note" role="status" style={{ marginLeft: "auto" }}>{datasets ? plural(total, "dataset") : ""}</span></div>
      {error ? <ErrorState title="Datasets did not load" message={error} onRetry={() => void load()} /> : !datasets ? <SkeletonRows rows={6} label="Loading datasets" /> : !datasets.length ? nothing
        : <div className="table-wrap"><table className="table"><thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col" className="num">Rows</th><th scope="col" className="num">Columns</th><th scope="col" className="num">Size</th><th scope="col">Quality</th><th scope="col">Uploaded</th></tr></thead>
          <tbody>{datasets.map((dataset) => {
            const Icon = fileIcon(dataset.file_format);
            return <tr key={dataset.id} onClick={() => open(dataset.id)} style={{ cursor: "pointer" }}>
              <td className="strong"><button type="button" className="toolbar" style={{ gap: 10, flexWrap: "nowrap", textAlign: "left" }} onClick={(event) => { event.stopPropagation(); open(dataset.id); }}><Icon size={16} strokeWidth={1.6} aria-hidden style={{ color: "var(--muted)", flex: "none" }} />{dataset.original_filename}</button></td>
              <td><StatusBadge status={dataset.ingestion_status} /></td><td className="num">{dataset.row_count?.toLocaleString() ?? "–"}</td><td className="num">{dataset.column_count?.toLocaleString() ?? "–"}</td><td className="num">{formatBytes(dataset.file_size_bytes)}</td>
              <td><TrustBadge score={scores[dataset.id]} /></td><td title={formatDateTime(dataset.created_at)} style={{ whiteSpace: "nowrap" }}>{timeAgo(dataset.created_at)}</td></tr>;
          })}</tbody></table></div>}
      {pager}
    </section> : <div className="browse">
      <section className="card browse-list" aria-label="Datasets"><div className="browse-filter">{filters}</div>
        {error ? <ErrorState message={error} onRetry={() => void load()} /> : !datasets ? <SkeletonRows rows={6} label="Loading datasets" /> : !datasets.length ? nothing
          : <div className="browse-items list">{datasets.map((dataset) => {
            const Icon = fileIcon(dataset.file_format);
            return <button key={dataset.id} type="button" className="row" aria-pressed={dataset.id === datasetId} onClick={() => open(dataset.id)}><Icon size={15} strokeWidth={1.6} aria-hidden />
              <span><strong>{dataset.original_filename}</strong><small>{dataset.ingestion_status === "FAILED" ? "Could not be read" : dataset.row_count === null ? formatBytes(dataset.file_size_bytes) : `${plural(dataset.row_count, "row")} · ${formatBytes(dataset.file_size_bytes)}`}</small></span></button>;
          })}</div>}
        {pager}
      </section>
      <aside ref={detail} className="detail" aria-label="Dataset detail" style={{ scrollMarginTop: 72 }}>
        {selected ? <DatasetDetail key={selected.id} workspaceId={workspaceId} dataset={selected} canManage={canManage} tab={tab} onTab={setTab} onDelete={() => void remove(selected)} onClose={closeDetail} />
          : detailError ? <div className="card"><ErrorState title="Dataset unavailable" message={detailError} /><div className="toolbar" style={{ justifyContent: "center", paddingBottom: 24 }}><button type="button" className="btn" onClick={closeDetail}><Database size={14} aria-hidden />All datasets</button></div></div>
          : <div className="card"><SkeletonRows rows={8} label="Loading dataset" /></div>}
      </aside>
    </div>}
    {uploadOpen && <UploadDialog workspaceId={workspaceId} initialFile={dropped} close={closeUpload} uploaded={(dataset) => {
      closeUpload();
      toast(dataset?.ingestion_status === "FAILED" ? "Uploaded, but the file could not be read" : "Dataset uploaded", dataset?.ingestion_status === "FAILED" ? "danger" : "success");
      void load();
      if (dataset?.id) open(dataset.id);
    }} />}
    {dialog}
  </main>;
}
